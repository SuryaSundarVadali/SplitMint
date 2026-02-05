import express from 'express';
import { z } from 'zod';
import supabase from '../database/db.js';
import { authenticateToken, AuthRequest } from '../middleware/auth.js';

const router = express.Router();
router.use(authenticateToken);

const mintSenseSchema = z.object({
  text: z.string().min(1),
  group_id: z.number()
});

interface ParsedExpense {
  description: string;
  amount: number;
  confidence: number;
  payer?: string;
  participants?: string[];
  category?: string;
}

// Simple NLP parser for expense statements
function parseExpenseText(text: string): ParsedExpense {
  const result: ParsedExpense = {
    description: '',
    amount: 0,
    confidence: 0,
    category: 'other'
  };

  // Extract amount - look for numbers with currency symbols or decimal points
  const amountPatterns = [
    /\$(\d+\.?\d*)/,           // $50, $50.00
    /(\d+\.?\d*)\s*(?:dollars?|usd)/i, // 50 dollars, 50.00 USD
    /(?:paid|spent|cost)\s+\$?(\d+\.?\d*)/i, // paid $50, spent 50
  ];

  let amount = 0;
  for (const pattern of amountPatterns) {
    const match = text.match(pattern);
    if (match) {
      amount = parseFloat(match[1]);
      result.confidence += 0.3;
      break;
    }
  }
  result.amount = amount;

  // Extract payer
  const payerPatterns = [
    /(?:I|i)\s+(?:paid|spent|bought)/i,
    /(?:paid|spent)\s+by\s+(\w+)/i,
    /(\w+)\s+(?:paid|spent|bought)/i,
  ];

  for (const pattern of payerPatterns) {
    const match = text.match(pattern);
    if (match) {
      if (match[0].toLowerCase().includes('i ')) {
        result.payer = 'me';
      } else if (match[1]) {
        result.payer = match[1];
      }
      result.confidence += 0.2;
      break;
    }
  }

  // Categorize expense
  const categories = {
    food: /(?:dinner|lunch|breakfast|meal|restaurant|food|ate|pizza|burger)/i,
    transport: /(?:uber|taxi|gas|fuel|transport|ride|drive|bus|train)/i,
    entertainment: /(?:movie|concert|tickets|show|game|entertainment)/i,
    groceries: /(?:grocery|groceries|supermarket|store)/i,
    accommodation: /(?:hotel|airbnb|accommodation|room|stay)/i,
    utilities: /(?:electricity|water|gas|internet|utilities)/i,
  };

  for (const [category, pattern] of Object.entries(categories)) {
    if (pattern.test(text)) {
      result.category = category;
      result.confidence += 0.2;
      break;
    }
  }

  // Extract description - remove amount and payer info, clean up
  let description = text
    .replace(/\$?\d+\.?\d*/g, '') // Remove amounts
    .replace(/(?:I|i)\s+(?:paid|spent|bought)/gi, '')
    .replace(/(?:paid|spent)\s+by\s+\w+/gi, '')
    .replace(/(?:for|on)\s+/gi, '')
    .trim();

  // If description is too short, use category as fallback
  if (description.length < 3 && result.category && result.category !== 'other') {
    description = result.category.charAt(0).toUpperCase() + result.category.slice(1);
  } else if (description.length < 3) {
    description = 'Expense';
  }

  result.description = description;
  result.confidence += 0.3;

  return result;
}

// Parse natural language expense
router.post('/parse', async (req: AuthRequest, res) => {
  try {
    const { text, group_id } = mintSenseSchema.parse(req.body);

    // Verify group ownership
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .select('*')
      .eq('id', group_id)
      .eq('owner_id', req.userId!)
      .single();

    if (groupError || !group) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Get participants for matching
    const { data: participants, error: participantsError } = await supabase
      .from('participants')
      .select('*')
      .eq('group_id', group_id);

    if (participantsError) {
      return res.status(500).json({ error: 'Failed to fetch participants' });
    }

    const parsed = parseExpenseText(text);

    // Try to match payer to participant
    let matchedPayer = null;
    if (parsed.payer && participants) {
      const payerLower = parsed.payer.toLowerCase();
      matchedPayer = participants.find(p => 
        p.name.toLowerCase().includes(payerLower) || 
        payerLower.includes(p.name.toLowerCase())
      );
    }

    res.json({
      parsed: {
        description: parsed.description,
        amount: parsed.amount,
        category: parsed.category,
        confidence: Math.min(parsed.confidence, 1),
        suggested_payer_id: matchedPayer?.id || null,
        suggested_payer_name: matchedPayer?.name || null
      },
      participants: participants || [],
      original_text: text
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: error.errors });
    }
    console.error('Parse error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Generate group summary
router.get('/summary/:groupId', async (req: AuthRequest, res) => {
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

    // Get expenses with payer names using join
    const { data: expenses, error: expensesError } = await supabase
      .from('expenses')
      .select(`
        *,
        participants:payer_id (
          name
        )
      `)
      .eq('group_id', req.params.groupId)
      .order('expense_date', { ascending: false });

    if (expensesError) {
      return res.status(500).json({ error: 'Failed to fetch expenses' });
    }

    // Flatten the join result
    const expensesFlattened = (expenses || []).map(e => ({
      ...e,
      payer_name: (e.participants as any)?.name || 'Unknown'
    }));

    // Get participants
    const { data: participants, error: participantsError } = await supabase
      .from('participants')
      .select('*')
      .eq('group_id', req.params.groupId);

    if (participantsError) {
      return res.status(500).json({ error: 'Failed to fetch participants' });
    }

    const balances = new Map();
    (participants || []).forEach(p => {
      balances.set(p.id, { name: p.name, paid: 0, owed: 0, balance: 0 });
    });

    // Calculate payments using aggregation
    const { data: payments, error: paymentsError } = await supabase
      .from('expenses')
      .select('payer_id, amount')
      .eq('group_id', req.params.groupId);

    if (!paymentsError && payments) {
      const paymentTotals = payments.reduce((acc, p) => {
        acc[p.payer_id] = (acc[p.payer_id] || 0) + p.amount;
        return acc;
      }, {} as Record<number, number>);

      Object.entries(paymentTotals).forEach(([payerId, total]) => {
        const bal = balances.get(Number(payerId));
        if (bal) bal.paid = total;
      });
    }

    // Calculate what each person owes
    const { data: splits, error: splitsError } = await supabase
      .from('expense_splits')
      .select(`
        participant_id,
        amount,
        expenses!inner(group_id)
      `)
      .eq('expenses.group_id', req.params.groupId);

    if (!splitsError && splits) {
      const oweTotals = splits.reduce((acc, s) => {
        acc[s.participant_id] = (acc[s.participant_id] || 0) + s.amount;
        return acc;
      }, {} as Record<number, number>);

      Object.entries(oweTotals).forEach(([participantId, total]) => {
        const bal = balances.get(Number(participantId));
        if (bal) bal.owed = total;
      });
    }

    balances.forEach(bal => {
      bal.balance = bal.paid - bal.owed;
    });

    // Generate readable summary
    const totalSpent = expensesFlattened.reduce((sum, e) => sum + e.amount, 0);
    const participantCount = participants?.length || 1;
    const summary = {
      group_name: group.name,
      total_expenses: expensesFlattened.length,
      total_spent: totalSpent,
      average_per_person: totalSpent / participantCount,
      participants: Array.from(balances.values()),
      top_spender: Array.from(balances.values()).sort((a, b) => b.paid - a.paid)[0],
      recent_expenses: expensesFlattened.slice(0, 5),
      summary_text: generateSummaryText(group, expensesFlattened, Array.from(balances.values()), totalSpent)
    };

    res.json(summary);
  } catch (error) {
    console.error('Summary error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

function generateSummaryText(group: any, expenses: any[], balances: any[], totalSpent: number): string {
  const participantCount = balances.length;
  const avgPerPerson = totalSpent / (participantCount || 1);
  
  let summary = `📊 Summary for "${group.name}"\n\n`;
  summary += `Total expenses: ${expenses.length}\n`;
  summary += `Total spent: $${totalSpent.toFixed(2)}\n`;
  summary += `Average per person: $${avgPerPerson.toFixed(2)}\n\n`;
  
  summary += `💰 Individual Contributions:\n`;
  balances.forEach(bal => {
    const status = bal.balance >= 0 ? `+$${bal.balance.toFixed(2)} (owed)` : `-$${Math.abs(bal.balance).toFixed(2)} (owes)`;
    summary += `${bal.name}: Paid $${bal.paid.toFixed(2)} | ${status}\n`;
  });

  // Settlement suggestions
  const debtors = balances.filter(b => b.balance < -0.01);
  const creditors = balances.filter(b => b.balance > 0.01);

  if (debtors.length > 0 && creditors.length > 0) {
    summary += `\n💸 Settlement Suggestions:\n`;
    const settlements = calculateMinimalSettlements(debtors, creditors);
    settlements.forEach(s => {
      summary += `${s.from} pays $${s.amount.toFixed(2)} to ${s.to}\n`;
    });
  } else {
    summary += `\n✅ All settled up!`;
  }

  return summary;
}

function calculateMinimalSettlements(debtors: any[], creditors: any[]): any[] {
  const settlements: any[] = [];
  const debtorsCopy = debtors.map(d => ({ ...d, remaining: Math.abs(d.balance) }));
  const creditorsCopy = creditors.map(c => ({ ...c, remaining: c.balance }));

  let i = 0, j = 0;
  while (i < debtorsCopy.length && j < creditorsCopy.length) {
    const debtor = debtorsCopy[i];
    const creditor = creditorsCopy[j];
    const amount = Math.min(debtor.remaining, creditor.remaining);

    if (amount > 0.01) {
      settlements.push({
        from: debtor.name,
        to: creditor.name,
        amount: Math.round(amount * 100) / 100
      });
    }

    debtor.remaining -= amount;
    creditor.remaining -= amount;

    if (debtor.remaining < 0.01) i++;
    if (creditor.remaining < 0.01) j++;
  }

  return settlements;
}

export default router;