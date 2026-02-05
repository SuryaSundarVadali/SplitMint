import express from 'express';
import { z } from 'zod';
import supabase from '../database/db.js';
import { authenticateToken, AuthRequest } from '../middleware/auth.js';

const router = express.Router();
router.use(authenticateToken);

const addMemberSchema = z.object({
  group_id: z.number(),
  name: z.string().min(1)
});

// Get members for a group
router.get('/group/:groupId', async (req: AuthRequest, res) => {
  try {
    // Get group to verify it exists
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .select('owner_id')
      .eq('id', req.params.groupId)
      .single();

    if (groupError || !group) {
      return res.status(404).json({ error: 'Group not found' });
    }

    // Get all members
    const { data: members, error } = await supabase
      .from('group_members')
      .select('*')
      .eq('group_id', req.params.groupId);

    if (error) {
      console.error('Members query error:', error);
      throw error;
    }

    console.log('📊 Found members for group', req.params.groupId, ':', members?.length || 0);

    // Get user details for each member
    const membersWithDetails = await Promise.all((members || []).map(async (m: any) => {
      const { data: user } = await supabase
        .from('users')
        .select('id, name, email')
        .eq('id', m.user_id)
        .single();
      
      return {
        ...m,
        user: user || { id: m.user_id, name: 'Unknown', email: '' }
      };
    }));

    // Get group owner info and add as admin
    const { data: owner } = await supabase
      .from('users')
      .select('id, name, email')
      .eq('id', group.owner_id)
      .single();

    const formattedMembers = [
      ...(owner ? [{
        id: 0,
        group_id: Number(req.params.groupId),
        user_id: owner.id,
        role: 'admin' as const,
        user: owner,
        joined_at: null
      }] : []),
      ...membersWithDetails
    ];

    res.json({ members: formattedMembers });
  } catch (error) {
    console.error('Get members error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Add member to group
router.post('/', async (req: AuthRequest, res) => {
  try {
    const data = addMemberSchema.parse(req.body);

    // Verify group exists
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .select('owner_id')
      .eq('id', data.group_id)
      .single();

    if (groupError || !group) {
      return res.status(404).json({ error: 'Group not found' });
    }

    // Check member limit (1 admin + 3 members = 4 total)
    const { count: memberCount } = await supabase
      .from('group_members')
      .select('*', { count: 'exact', head: true })
      .eq('group_id', data.group_id);

    if ((memberCount || 0) >= 3) {
      return res.status(400).json({ error: 'Maximum 3 members allowed (plus 1 admin)' });
    }

    // Create a simple user entry for the member (if not exists)
    // In a real app, you might want to create a proper user or link to existing one
    const memberEmail = `${data.name.toLowerCase().replace(/\s+/g, '.')}@member.local`;
    
    let userId: number;
    
    // Check if user already exists with this name
    const { data: existingUser } = await supabase
      .from('users')
      .select('id, email')
      .eq('email', memberEmail)
      .single();

    if (existingUser) {
      userId = existingUser.id;
    } else {
      // Create a new user entry for this member
      const { data: newUser, error: userCreateError } = await supabase
        .from('users')
        .insert({
          email: memberEmail,
          name: data.name,
          password_hash: 'member_account' // Placeholder, members added by name don't need login
        })
        .select('id')
        .single();

      if (userCreateError || !newUser) {
        throw new Error('Failed to create member user');
      }

      userId = newUser.id;
    }

    // Check if user is already the admin
    if (userId === group.owner_id) {
      return res.status(400).json({ error: 'User is already the admin of this group' });
    }

    // Check if already a member
    const { data: existingMember } = await supabase
      .from('group_members')
      .select('id')
      .eq('group_id', data.group_id)
      .eq('user_id', userId)
      .single();

    if (existingMember) {
      return res.status(400).json({ error: 'User is already a member of this group' });
    }

    // Add member
    const { data: newMember, error: insertError } = await supabase
      .from('group_members')
      .insert({
        group_id: data.group_id,
        user_id: userId,
        role: 'member'
      })
      .select()
      .single();

    if (insertError) throw insertError;

    console.log('✅ Added member:', data.name, 'to group', data.group_id);

    // Get user details
    const { data: userDetails } = await supabase
      .from('users')
      .select('id, name, email')
      .eq('id', userId)
      .single();

    res.status(201).json({
      ...newMember,
      user: userDetails
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: error.errors });
    }
    console.error('Add member error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Remove member from group
router.delete('/:id', async (req: AuthRequest, res) => {
  try {
    // Get member details
    const { data: member, error: memberError } = await supabase
      .from('group_members')
      .select(`
        *,
        group:groups(owner_id)
      `)
      .eq('id', req.params.id)
      .single();

    if (memberError || !member) {
      return res.status(404).json({ error: 'Member not found' });
    }

    // Verify user is admin (owner) of the group
    if ((member.group as any)?.owner_id !== req.userId) {
      return res.status(403).json({ error: 'Only the admin can remove members' });
    }

    // Delete member
    const { error: deleteError } = await supabase
      .from('group_members')
      .delete()
      .eq('id', req.params.id);

    if (deleteError) throw deleteError;

    res.json({ message: 'Member removed successfully' });
  } catch (error) {
    console.error('Remove member error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
