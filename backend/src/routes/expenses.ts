import express from 'express';
import { z } from 'zod';
import supabase from '../database/db.js';
import { authenticateToken, AuthRequest } from '../middleware/auth.js';

const router = express.Router();
router.use(authenticateToken);

const createExpenseSchema = z.object({
  group_id: z.number(),
  description: z.string().min(1),
  amount: z.number().positive(),
  payer_id: z.number(),
  expense_date: z.string(),
  split_mode: z.enum(['equal', 'custom', 'percentage']),
  splits: z.array(z.object({
    member_id: z.number(),
    amount: z.number()
  }))
});

// Helper function to calculate equal splits
function calculateEqualSplits(amount: number, participantIds: number[]): Map<number, number> {
  const splits = new Map<number, number>();
  const baseAmount = Math.floor((amount * 100) / participantIds.length) / 100;
  const remainder = Math.round((amount - baseAmount * participantIds.length) * 100) / 100;
  
  participantIds.forEach((id, index) => {
    splits.set(id, index === 0 ? baseAmount + remainder : baseAmount);
  });
  
  return splits;
}

// Get expenses for a group
router.get('/group/:groupId', async (req: AuthRequest, res) => {
  try {
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .select('owner_id')
      .eq('id', req.params.groupId)
      .single();

    if (groupError || !group) {
      return res.status(404).json({ error: 'Group not found' });
    }

    const { data: expenses, error: expensesError } = await supabase
      .from('expenses')
      .select('*')
      .eq('group_id', req.params.groupId)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (expensesError) throw expensesError;

    // Get splits for each expense
    const expensesWithSplits = await Promise.all((expenses || []).map(async (expense: any) => {
      // Get payer name
      const { data: payer } = await supabase
        .from('users')
        .select('name')
        .eq('id', expense.payer_id)
        .single();

      // Get splits
      const { data: splits, error: splitsError } = await supabase
        .from('expense_splits')
        .select('*')
        .eq('expense_id', expense.id);

      if (splitsError) throw splitsError;

      // Get member names for splits
      const splitsWithNames = await Promise.all((splits || []).map(async (split: any) => {
        const { data: member } = await supabase
          .from('users')
          .select('name')
          .eq('id', split.member_id)
          .single();
        
        return {
          ...split,
          member_name: member?.name || 'Unknown'
        };
      }));

      return { 
        ...expense, 
        payer_name: payer?.name || 'Unknown',
        splits: splitsWithNames
      };
    }));

    res.json({ expenses: expensesWithSplits });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create expense
router.post('/', async (req: AuthRequest, res) => {
  try {
    const data = createExpenseSchema.parse(req.body);

    // Verify group exists
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .select('owner_id')
      .eq('id', data.group_id)
      .single();

    if (groupError || !group) {
      return res.status(404).json({ error: 'Group not found' });
    }

    // Validate splits
    const totalSplit = data.splits.reduce((sum, split) => sum + split.amount, 0);
    if (Math.abs(totalSplit - data.amount) > 0.01) {
      return res.status(400).json({ error: 'Split amounts must equal total amount' });
    }

    // Create expense
    const { data: expenseData, error: expenseError } = await supabase
      .from('expenses')
      .insert({
        group_id: data.group_id,
        description: data.description,
        amount: data.amount,
        payer_id: data.payer_id,
        expense_date: data.expense_date,
        split_mode: data.split_mode
      })
      .select()
      .single();

    if (expenseError) throw expenseError;

    // Create splits
    const splitsToInsert = data.splits.map(split => ({
      expense_id: expenseData.id,
      participant_id: split.member_id,
      amount: split.amount
    }));

    const { error: splitsError } = await supabase
      .from('expense_splits')
      .insert(splitsToInsert);

    if (splitsError) throw splitsError;

    // Fetch complete expense
    const { data: expense, error: fetchError } = await supabase
      .from('expenses')
      .select('*')
      .eq('id', expenseData.id)
      .single();

    if (fetchError) throw fetchError;

    // Get payer name
    const { data: payer } = await supabase
      .from('users')
      .select('name')
      .eq('id', expense.payer_id)
      .single();

    // Get splits
    const { data: splits, error: splitsSelectError } = await supabase
      .from('expense_splits')
      .select('*')
      .eq('expense_id', expenseData.id);

    if (splitsSelectError) throw splitsSelectError;

    // Get member names for splits
    const splitsWithNames = await Promise.all((splits || []).map(async (split: any) => {
      const { data: member } = await supabase
        .from('users')
        .select('name')
        .eq('id', split.member_id)
        .single();
      
      return {
        ...split,
        member_name: member?.name || 'Unknown'
      };
    }));

    res.status(201).json({ 
      ...expense,
      payer_name: payer?.name || 'Unknown',
      splits: splitsWithNames
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: error.errors });
    }
    console.error('❌ Create expense error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update expense
router.put('/:id', async (req: AuthRequest, res) => {
  try {
    const { data: expense, error: expenseError } = await supabase
      .from('expenses')
      .select(`
        *,
        group:groups(owner_id)
      `)
      .eq('id', req.params.id)
      .single();

    if (expenseError || !expense || expense.group?.owner_id !== req.userId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const data = createExpenseSchema.partial().parse(req.body);

    if (data.splits) {
      const totalSplit = data.splits.reduce((sum, split) => sum + split.amount, 0);
      const amount = data.amount || expense.amount;
      if (Math.abs(totalSplit - amount) > 0.01) {
        return res.status(400).json({ error: 'Split amounts must equal total amount' });
      }
    }

    // Update expense fields
    const updateFields: any = {};
    if (data.description !== undefined) updateFields.description = data.description;
    if (data.amount !== undefined) updateFields.amount = data.amount;
    if (data.payer_id !== undefined) updateFields.payer_id = data.payer_id;
    if (data.expense_date !== undefined) updateFields.expense_date = data.expense_date;
    if (data.split_mode !== undefined) updateFields.split_mode = data.split_mode;
    updateFields.updated_at = new Date().toISOString();

    if (Object.keys(updateFields).length > 1) { // more than just updated_at
      const { error: updateError } = await supabase
        .from('expenses')
        .update(updateFields)
        .eq('id', req.params.id);

      if (updateError) throw updateError;
    }

    // Update splits if provided
    if (data.splits) {
      // Delete existing splits
      const { error: deleteError } = await supabase
        .from('expense_splits')
        .delete()
        .eq('expense_id', req.params.id);

      if (deleteError) throw deleteError;

      // Insert new splits
      const splitsToInsert = data.splits.map(split => ({
        expense_id: parseInt(req.params.id),
        member_id: split.member_id,
        amount: split.amount
      }));

      const { error: insertError } = await supabase
        .from('expense_splits')
        .insert(splitsToInsert);

      if (insertError) throw insertError;
    }

    // Fetch updated expense
    const { data: updated, error: fetchError } = await supabase
      .from('expenses')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (fetchError) throw fetchError;

    // Get payer name
    const { data: payer } = await supabase
      .from('users')
      .select('name')
      .eq('id', updated.payer_id)
      .single();

    // Get splits
    const { data: splits, error: splitsError } = await supabase
      .from('expense_splits')
      .select('*')
      .eq('expense_id', req.params.id);

    if (splitsError) throw splitsError;

    // Get member names for splits
    const splitsWithNames = await Promise.all((splits || []).map(async (split: any) => {
      const { data: member } = await supabase
        .from('users')
        .select('name')
        .eq('id', split.member_id)
        .single();
      
      return {
        ...split,
        member_name: member?.name || 'Unknown'
      };
    }));

    res.json({ 
      ...updated,
      payer_name: payer?.name || 'Unknown',
      splits: splitsWithNames
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: error.errors });
    }
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete expense
router.delete('/:id', async (req: AuthRequest, res) => {
  try {
    const { data: expense, error: expenseError } = await supabase
      .from('expenses')
      .select(`
        *,
        group:groups(owner_id)
      `)
      .eq('id', req.params.id)
      .single();

    if (expenseError || !expense || expense.group?.owner_id !== req.userId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const { error: deleteError } = await supabase
      .from('expenses')
      .delete()
      .eq('id', req.params.id);

    if (deleteError) throw deleteError;

    res.json({ message: 'Expense deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Search and filter expenses
router.get('/group/:groupId/search', async (req: AuthRequest, res) => {
  try {
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .select('*')
      .eq('id', req.params.groupId)
      .eq('owner_id', req.userId!)
      .single();

    if (groupError || !group) {
      return res.status(403).json({ error: 'Access denied' });
    }

    let query = supabase
      .from('expenses')
      .select('*')
      .eq('group_id', req.params.groupId);

    // Text search
    if (req.query.q) {
      query = query.ilike('description', `%${req.query.q}%`);
    }

    // Date range
    if (req.query.from) {
      query = query.gte('expense_date', req.query.from as string);
    }
    if (req.query.to) {
      query = query.lte('expense_date', req.query.to as string);
    }

    // Amount range
    if (req.query.minAmount) {
      query = query.gte('amount', parseFloat(req.query.minAmount as string));
    }
    if (req.query.maxAmount) {
      query = query.lte('amount', parseFloat(req.query.maxAmount as string));
    }

    // Member filter - needs special handling
    if (req.query.memberId) {
      // Get expense IDs that involve this member
      const { data: splits } = await supabase
        .from('expense_splits')
        .select('expense_id')
        .eq('member_id', req.query.memberId as string);

      const expenseIds = splits?.map(s => s.expense_id) || [];
      
      // Filter by payer_id OR expense IDs from splits
      query = query.or(`payer_id.eq.${req.query.memberId},id.in.(${expenseIds.join(',')})`);
    }

    query = query
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false });

    const { data: expenses, error: expensesError } = await query;

    if (expensesError) throw expensesError;

    // Get splits for each expense
    const expensesWithSplits = await Promise.all((expenses || []).map(async (expense: any) => {
      // Get payer name
      const { data: payer } = await supabase
        .from('users')
        .select('name')
        .eq('id', expense.payer_id)
        .single();

      // Get splits
      const { data: splits, error: splitsError } = await supabase
        .from('expense_splits')
        .select('*')
        .eq('expense_id', expense.id);

      if (splitsError) throw splitsError;

      // Get member names for splits
      const splitsWithNames = await Promise.all((splits || []).map(async (split: any) => {
        const { data: member } = await supabase
          .from('users')
          .select('name')
          .eq('id', split.member_id)
          .single();
        
        return {
          ...split,
          member_name: member?.name || 'Unknown'
        };
      }));

      return { 
        ...expense,
        payer_name: payer?.name || 'Unknown',
        splits: splitsWithNames
      };
    }));

    res.json({ expenses: expensesWithSplits });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;