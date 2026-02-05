import express from 'express';
import { z } from 'zod';
import supabase from '../database/db.js';
import { authenticateToken, AuthRequest } from '../middleware/auth.js';

const router = express.Router();
router.use(authenticateToken);

const createGroupSchema = z.object({
  name: z.string().min(1)
});

const updateGroupSchema = z.object({
  name: z.string().min(1).optional()
});

// Get all groups for user
router.get('/', async (req: AuthRequest, res) => {
  try {
    // Get groups
    const { data: groups, error } = await supabase
      .from('groups')
      .select('*')
      .eq('owner_id', req.userId!)
      .order('created_at', { ascending: false });

    if (error) throw error;

    // Get member counts and expenses for each group
    const formattedGroups = await Promise.all((groups || []).map(async (group) => {
      // Count members
      const { count: memberCount } = await supabase
        .from('group_members')
        .select('*', { count: 'exact', head: true })
        .eq('group_id', group.id);

      // Get total spent
      const { data: expenses } = await supabase
        .from('expenses')
        .select('amount')
        .eq('group_id', group.id);

      const total_spent = expenses?.reduce((sum, exp) => sum + (parseFloat(exp.amount) || 0), 0) || 0;

      return {
        ...group,
        participant_count: memberCount || 0,
        total_spent
      };
    }));

    res.json({ groups: formattedGroups || [] });
  } catch (error) {
    console.error('Get groups error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get group by ID
router.get('/:id', async (req: AuthRequest, res) => {
  try {
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .select('*')
      .eq('id', req.params.id)
      .eq('owner_id', req.userId!)
      .single();

    if (groupError || !group) {
      return res.status(404).json({ error: 'Group not found' });
    }

    const { data: participants, error: participantsError } = await supabase
      .from('participants')
      .select('*')
      .eq('group_id', req.params.id);

    if (participantsError) throw participantsError;

    res.json({ group, participants: participants || [] });
  } catch (error) {
    console.error('Get group error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create group
router.post('/', async (req: AuthRequest, res) => {
  try {
    const { name } = createGroupSchema.parse(req.body);

    const { data: newGroup, error } = await supabase
      .from('groups')
      .insert({ name, owner_id: req.userId! })
      .select()
      .single();

    if (error) throw error;

    res.status(201).json(newGroup);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: error.errors });
    }
    console.error('Create group error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update group
router.put('/:id', async (req: AuthRequest, res) => {
  try {
    const { name } = updateGroupSchema.parse(req.body);

    // Check if group exists and user owns it
    const { data: group, error: checkError } = await supabase
      .from('groups')
      .select('*')
      .eq('id', req.params.id)
      .eq('owner_id', req.userId!)
      .single();

    if (checkError || !group) {
      return res.status(404).json({ error: 'Group not found' });
    }

    if (name) {
      const { data: updated, error: updateError } = await supabase
        .from('groups')
        .update({ name })
        .eq('id', req.params.id)
        .select()
        .single();

      if (updateError) throw updateError;
      res.json(updated);
    } else {
      res.json(group);
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: error.errors });
    }
    console.error('Update group error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete group
router.delete('/:id', async (req: AuthRequest, res) => {
  try {
    // Check if group exists and user owns it
    const { data: group, error: checkError } = await supabase
      .from('groups')
      .select('*')
      .eq('id', req.params.id)
      .eq('owner_id', req.userId!)
      .single();

    if (checkError || !group) {
      return res.status(404).json({ error: 'Group not found' });
    }

    const { error: deleteError } = await supabase
      .from('groups')
      .delete()
      .eq('id', req.params.id);

    if (deleteError) throw deleteError;

    res.json({ message: 'Group deleted successfully' });
  } catch (error) {
    console.error('Delete group error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;