import express from 'express';
import supabase from '../database/db.js';
import { authenticateToken, AuthRequest } from '../middleware/auth.js';

const router = express.Router();
router.use(authenticateToken);

interface Balance {
  memberId: number;
  memberName: string;
  paid: number;
  owed: number;
  balance: number;
}

interface Settlement {
  from: string;
  to: string;
  amount: number;
  fromId: number;
  toId: number;
}

// Calculate balances for a group
router.get('/group/:groupId', async (req: AuthRequest, res) => {
  try {
    // Verify group exists
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .select('owner_id')
      .eq('id', req.params.groupId)
      .single();

    if (groupError || !group) {
      return res.status(404).json({ error: 'Group not found' });
    }

    // Get all members
    const { data: groupMembers, error: membersError } = await supabase
      .from('group_members')
      .select('user_id')
      .eq('group_id', req.params.groupId);

    if (membersError) {
      console.error('Members error:', membersError);
      return res.status(500).json({ error: 'Database error' });
    }

    // Add owner to the members list
    const allMemberIds = [
      group.owner_id,
      ...(groupMembers || []).map((m: any) => m.user_id)
    ];

    // Get user details for all members
    const { data: users, error: usersError } = await supabase
      .from('users')
      .select('id, name')
      .in('id', allMemberIds);

    if (usersError) {
      console.error('Users error:', usersError);
      return res.status(500).json({ error: 'Database error' });
    }

    const userMap = new Map(users?.map(u => [u.id, u.name]) || []);
    const balances = new Map<number, Balance>();

    // Initialize balances
    allMemberIds.forEach((userId: number) => {
      balances.set(userId, {
        memberId: userId,
        memberName: userMap.get(userId) || 'Unknown',
        paid: 0,
        owed: 0,
        balance: 0
      });
    });

    // Calculate what each participant paid
    const { data: payments, error: paymentsError } = await supabase
      .from('expenses')
      .select('payer_id, amount')
      .eq('group_id', req.params.groupId);

    if (paymentsError) {
      return res.status(500).json({ error: 'Database error' });
    }

    // Aggregate payments by payer_id
    const paymentTotals = new Map<number, number>();
    payments?.forEach(p => {
      const current = paymentTotals.get(p.payer_id) || 0;
      paymentTotals.set(p.payer_id, current + parseFloat(p.amount));
    });

    paymentTotals.forEach((total, payerId) => {
      const balance = balances.get(payerId);
      if (balance) {
        balance.paid = total;
      }
    });

    // Calculate what each member owes - get all expense splits first
    const { data: allExpenseSplits, error: splitsError } = await supabase
      .from('expense_splits')
      .select('participant_id, amount, expense_id');

    if (splitsError) {
      console.error('Expense splits error:', splitsError);
      return res.status(500).json({ error: 'Database error' });
    }

    // Get all expenses for this group
    const { data: groupExpenses } = await supabase
      .from('expenses')
      .select('id')
      .eq('group_id', req.params.groupId);

    const expenseIds = new Set(groupExpenses?.map(e => e.id) || []);

    // Filter splits that belong to this group's expenses
    const expenseSplits = allExpenseSplits?.filter(es => expenseIds.has(es.expense_id)) || [];

    // Aggregate owes by member_id (participant_id in DB)
    const owesTotals = new Map<number, number>();
    expenseSplits.forEach(es => {
      const current = owesTotals.get(es.participant_id) || 0;
      owesTotals.set(es.participant_id, current + parseFloat(es.amount));
    });

    owesTotals.forEach((total, memberId) => {
      const balance = balances.get(memberId);
      if (balance) {
        balance.owed = total;
      }
    });

    // Calculate net balance
    balances.forEach(balance => {
      balance.balance = balance.paid - balance.owed;
    });

    // Calculate settlements (minimal transactions)
    const settlements = calculateSettlements(Array.from(balances.values()));

    // Get total group stats
    const { data: expenses, error: expensesError } = await supabase
      .from('expenses')
      .select('amount')
      .eq('group_id', req.params.groupId);

    if (expensesError) {
      return res.status(500).json({ error: 'Database error' });
    }

    const stats = {
      expense_count: expenses?.length || 0,
      total_spent: expenses?.reduce((sum, e) => sum + parseFloat(e.amount), 0) || 0
    };

    res.json({
      balances: Array.from(balances.values()),
      settlements,
      stats
    });
  } catch (error) {
    console.error('❌ Balances error for group', req.params.groupId, ':', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Calculate minimal settlement suggestions
function calculateSettlements(balances: Balance[]): Settlement[] {
  const settlements: Settlement[] = [];
  
  // Separate debtors and creditors
  const debtors = balances.filter(b => b.balance < -0.01).map(b => ({
    ...b,
    remaining: -b.balance
  }));
  
  const creditors = balances.filter(b => b.balance > 0.01).map(b => ({
    ...b,
    remaining: b.balance
  }));

  // Sort by amount (largest first)
  debtors.sort((a, b) => b.remaining - a.remaining);
  creditors.sort((a, b) => b.remaining - a.remaining);

  let i = 0, j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];

    const amount = Math.min(debtor.remaining, creditor.remaining);

    if (amount > 0.01) {
      settlements.push({
        from: debtor.memberName,
        to: creditor.memberName,
        amount: Math.round(amount * 100) / 100,
        fromId: debtor.memberId,
        toId: creditor.memberId
      });
    }

    debtor.remaining -= amount;
    creditor.remaining -= amount;

    if (debtor.remaining < 0.01) i++;
    if (creditor.remaining < 0.01) j++;
  }

  return settlements;
}

// Get member-wise breakdown
router.get('/group/:groupId/member/:memberId', async (req: AuthRequest, res) => {
  try {
    // Check group access
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .select('*')
      .eq('id', req.params.groupId)
      .eq('owner_id', req.userId!)
      .single();

    if (groupError || !group) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Get member
    const { data: member, error: memberError } = await supabase
      .from('users')
      .select('id, name, email')
      .eq('id', req.params.memberId)
      .single();

    if (memberError || !member) {
      return res.status(404).json({ error: 'Member not found' });
    }

    // What they paid
    const { data: paidExpenses, error: paidError } = await supabase
      .from('expenses')
      .select('amount')
      .eq('payer_id', req.params.memberId)
      .eq('group_id', req.params.groupId);

    if (paidError) {
      return res.status(500).json({ error: 'Database error' });
    }

    const total_paid = paidExpenses?.reduce((sum, e) => sum + parseFloat(e.amount), 0) || 0;

    // What they owe
    const { data: owedSplits, error: owedError } = await supabase
      .from('expense_splits')
      .select('amount, expenses!inner(group_id)')
      .eq('member_id', req.params.memberId)
      .eq('expenses.group_id', req.params.groupId);

    if (owedError) {
      return res.status(500).json({ error: 'Database error' });
    }

    const total_owed = owedSplits?.reduce((sum, es) => sum + parseFloat(es.amount), 0) || 0;

    // Detailed breakdown by other members
    const { data: allMembers, error: allMembersError } = await supabase
      .from('group_members')
      .select('user_id, users!inner(id, name)')
      .eq('group_id', req.params.groupId)
      .neq('user_id', req.params.memberId);

    if (allMembersError) {
      return res.status(500).json({ error: 'Database error' });
    }

    // Get all expenses where this member was the payer
    const { data: expensesIPaid, error: expensesIPaidError } = await supabase
      .from('expenses')
      .select('id, amount')
      .eq('payer_id', req.params.memberId)
      .eq('group_id', req.params.groupId);

    if (expensesIPaidError) {
      return res.status(500).json({ error: 'Database error' });
    }

    // Get splits for expenses I paid
    const expenseIds = expensesIPaid?.map(e => e.id) || [];
    let theyOweMeMap = new Map<number, number>();
    
    if (expenseIds.length > 0) {
      const { data: splitsTheyOweMe, error: splitsTheyOweMeError } = await supabase
        .from('expense_splits')
        .select('member_id, amount')
        .in('expense_id', expenseIds)
        .neq('member_id', req.params.memberId);

      if (!splitsTheyOweMeError && splitsTheyOweMe) {
        splitsTheyOweMe.forEach(split => {
          const current = theyOweMeMap.get(split.member_id) || 0;
          theyOweMeMap.set(split.member_id, current + parseFloat(split.amount));
        });
      }
    }

    // Get all expenses where other members were payers
    const { data: expensesTheyPaid, error: expensesTheyPaidError } = await supabase
      .from('expenses')
      .select('id, payer_id')
      .eq('group_id', req.params.groupId)
      .neq('payer_id', req.params.memberId);

    if (expensesTheyPaidError) {
      return res.status(500).json({ error: 'Database error' });
    }

    // Get splits where I owe them
    const theirExpenseIds = expensesTheyPaid?.map(e => e.id) || [];
    let iOweThemMap = new Map<number, number>();
    
    if (theirExpenseIds.length > 0) {
      const { data: splitsIOwe, error: splitsIOweError } = await supabase
        .from('expense_splits')
        .select('amount, expenses!inner(payer_id)')
        .in('expense_id', theirExpenseIds)
        .eq('member_id', req.params.memberId);

      if (!splitsIOweError && splitsIOwe) {
        splitsIOwe.forEach(split => {
          const payerId = (split as any).expenses.payer_id;
          const current = iOweThemMap.get(payerId) || 0;
          iOweThemMap.set(payerId, current + parseFloat(split.amount));
        });
      }
    }

    // Build breakdown
    const breakdown = allMembers?.map((m: any) => ({
      id: m.user_id,
      name: m.users?.name || 'Unknown',
      they_owe_me: theyOweMeMap.get(m.user_id) || 0,
      i_owe_them: iOweThemMap.get(m.user_id) || 0
    })) || [];

    res.json({
      member,
      total_paid,
      total_owed,
      balance: total_paid - total_owed,
      breakdown
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;