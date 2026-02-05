import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { groups, members, balances, expenses, mintsense } from '../api';
import { MintSense } from '../components/MintSense';
import { useAuth } from '../context/AuthContext';
import {
  ArrowLeft,
  Plus,
  Users,
  User,
  Receipt,
  TrendingUp,
  Trash2,
  Sparkles,
  Download,
  Shield,
  UserPlus,
  Crown,
  Mail
} from 'lucide-react';

interface Member {
  id: number;
  group_id: number;
  user_id: number;
  role: 'admin' | 'member';
  user: {
    id: number;
    name: string;
    email: string;
  };
  joined_at: string | null;
}

interface Expense {
  id: number;
  description: string;
  amount: number;
  payer_id: number;
  payer_name: string;
  expense_date: string;
  split_mode: string;
  splits: Array<{ member_id: number; member_name: string; amount: number }>;
}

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
}

export const GroupDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [group, setGroup] = useState<any>(null);
  const [membersList, setMembersList] = useState<Member[]>([]);
  const [expensesList, setExpensesList] = useState<Expense[]>([]);
  const [balanceData, setBalanceData] = useState<{ balances: Balance[]; settlements: Settlement[]; stats: any } | null>(null);
  const [activeTab, setActiveTab] = useState<'expenses' | 'balances' | 'settlements' | 'members'>('expenses');
  const [loading, setLoading] = useState(true);

  // Modals
  const [showAddMember, setShowAddMember] = useState(false);
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [showMintSense, setShowMintSense] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [aiSummary, setAiSummary] = useState<any>(null);
  const [newMemberName, setNewMemberName] = useState('');

  // Expense form
  const [expenseForm, setExpenseForm] = useState({
    description: '',
    amount: '',
    payer_id: '',
    expense_date: new Date().toISOString().split('T')[0],
    split_mode: 'equal' as 'equal' | 'custom' | 'percentage',
    members: [] as number[],
    customSplits: {} as Record<number, string>,
    percentageSplits: {} as Record<number, string>
  });

  useEffect(() => {
    if (id) {
      loadGroupData();
    }
  }, [id]);

  const loadGroupData = async () => {
    try {
      setLoading(true);
      const [groupRes, membersRes, expensesRes, balancesRes] = await Promise.all([
        groups.getById(Number(id)),
        members.getByGroup(Number(id)),
        expenses.getByGroup(Number(id)),
        balances.getByGroup(Number(id))
      ]);

      setGroup(groupRes.data.group);
      setMembersList(membersRes.data.members);
      setExpensesList(expensesRes.data.expenses);
      setBalanceData(balancesRes.data);
    } catch (error) {
      console.error('Failed to load group data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await members.add({
        group_id: Number(id),
        name: newMemberName
      });
      setNewMemberName('');
      setShowAddMember(false);
      loadGroupData();
    } catch (error: any) {
      alert(error.response?.data?.error || 'Failed to add member');
    }
  };

  const handleRemoveMember = async (memberId: number, memberName: string) => {
    if (confirm(`Are you sure you want to remove ${memberName} from this group?`)) {
      try {
        await members.remove(memberId);
        loadGroupData();
      } catch (error: any) {
        alert(error.response?.data?.error || 'Failed to remove member');
      }
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const amount = parseFloat(expenseForm.amount);
      const memberIds = expenseForm.members.length > 0
        ? expenseForm.members
        : membersList.map(m => m.user_id);

      let splits: any[] = [];

      // Calculate splits based on mode
      if (expenseForm.split_mode === 'equal') {
        const splitAmount = amount / memberIds.length;
        splits = memberIds.map(mid => ({
          member_id: mid,
          amount: Math.round(splitAmount * 100) / 100
        }));
        // Adjust for rounding
        const total = splits.reduce((sum, s) => sum + s.amount, 0);
        if (total !== amount) {
          splits[0].amount += Math.round((amount - total) * 100) / 100;
        }
      } else if (expenseForm.split_mode === 'custom') {
        splits = memberIds.map(mid => ({
          member_id: mid,
          amount: parseFloat(expenseForm.customSplits[mid] || '0')
        }));
        const total = splits.reduce((sum, s) => sum + s.amount, 0);
        if (Math.abs(total - amount) > 0.01) {
          alert(`Custom splits must equal the total amount. Current total: $${total.toFixed(2)}`);
          return;
        }
      } else if (expenseForm.split_mode === 'percentage') {
        const totalPercentage = memberIds.reduce((sum, mid) => 
          sum + parseFloat(expenseForm.percentageSplits[mid] || '0'), 0
        );
        if (Math.abs(totalPercentage - 100) > 0.01) {
          alert(`Percentages must add up to 100%. Current total: ${totalPercentage.toFixed(1)}%`);
          return;
        }
        splits = memberIds.map(mid => {
          const percentage = parseFloat(expenseForm.percentageSplits[mid] || '0');
          return {
            member_id: mid,
            amount: Math.round((amount * percentage / 100) * 100) / 100
          };
        });
        // Adjust for rounding
        const total = splits.reduce((sum, s) => sum + s.amount, 0);
        if (total !== amount) {
          splits[0].amount += Math.round((amount - total) * 100) / 100;
        }
      }

      await expenses.create({
        group_id: Number(id),
        description: expenseForm.description,
        amount,
        payer_id: Number(expenseForm.payer_id),
        expense_date: expenseForm.expense_date,
        split_mode: expenseForm.split_mode,
        splits
      });

      setExpenseForm({
        description: '',
        amount: '',
        payer_id: '',
        expense_date: new Date().toISOString().split('T')[0],
        split_mode: 'equal',
        members: [],
        customSplits: {},
        percentageSplits: {}
      });
      setShowAddExpense(false);
      setShowMintSense(false);
      loadGroupData();
    } catch (error: any) {
      alert(error.response?.data?.error || 'Failed to add expense');
    }
  };

  const handleMintSenseParsed = (parsed: any) => {
    setExpenseForm({
      ...expenseForm,
      description: parsed.description || '',
      amount: parsed.amount || '',
      payer_id: parsed.payer_id || ''
    });
  };

  const loadAISummary = async () => {
    try {
      const response = await mintsense.getSummary(Number(id));
      setAiSummary(response.data);
      setShowSummary(true);
    } catch (error) {
      console.error('Failed to load AI summary:', error);
    }
  };

  const exportSummary = () => {
    if (!aiSummary) return;
    const blob = new Blob([aiSummary.summary_text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${group?.name || 'group'}-summary.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteExpense = async (expenseId: number) => {
    if (confirm('Are you sure you want to delete this expense?')) {
      try {
        await expenses.delete(expenseId);
        loadGroupData();
      } catch (error) {
        alert('Failed to delete expense');
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-dark-950 via-dark-850 to-dark-900 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary-600/30 border-t-primary-600 rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-400 text-lg">Loading...</p>
        </div>
      </div>
    );
  }

  const isAdmin = group?.owner_id === user?.id;

  return (
    <div className="min-h-screen bg-gradient-to-br from-dark-950 via-dark-850 to-dark-900">
      {/* Header */}
      <header className="bg-dark-900/50 border-b border-gray-800/50 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <button
            onClick={() => navigate('/dashboard')}
            className="flex items-center gap-2 text-gray-400 hover:text-primary-400 mb-4 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
            Back to Dashboard
          </button>
          <div className="flex justify-between items-center">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <h1 className="text-3xl font-bold text-white">{group?.name}</h1>
                {isAdmin && (
                  <span className="flex items-center gap-1 px-3 py-1 bg-gradient-to-r from-primary-600/20 to-accent-pink/20 border border-primary-600/30 rounded-full text-xs font-semibold text-primary-400">
                    <Crown className="w-3 h-3" />
                    Admin
                  </span>
                )}
              </div>
              <p className="text-gray-400 mt-1">{membersList.length} members • {expensesList.length} expenses</p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={loadAISummary}
                className="btn-secondary flex items-center gap-2 bg-gradient-to-r from-purple-600/80 to-pink-600/80 hover:from-purple-700/80 hover:to-pink-700/80"
              >
                <Sparkles className="w-4 h-4" />
                AI Summary
              </button>
              <button
                onClick={() => setShowAddMember(true)}
                className="btn-secondary flex items-center gap-2"
                disabled={membersList.filter(m => m.role === 'member').length >= 3}
              >
                <UserPlus className="w-4 h-4" />
                Add Member
              </button>
              <button
                onClick={() => setShowAddExpense(true)}
                className="btn-primary flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Add Expense
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Stats Cards */}
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
          <div className="card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-400 text-sm">Total Spent</p>
                <p className="text-3xl font-bold text-white">${balanceData?.stats?.total_spent?.toFixed(2) || '0.00'}</p>
              </div>
              <Receipt className="w-12 h-12 text-primary-500" />
            </div>
          </div>
          <div className="card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-400 text-sm">Members</p>
                <p className="text-3xl font-bold text-white">{membersList.length}</p>
              </div>
              <Users className="w-12 h-12 text-blue-500" />
            </div>
          </div>
          <div className="card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-400 text-sm">Expenses</p>
                <p className="text-3xl font-bold text-white">{expensesList.length}</p>
              </div>
              <TrendingUp className="w-12 h-12 text-purple-500" />
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-4 mb-6 border-b border-gray-800/50">
          {(['expenses', 'members', 'balances', 'settlements'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`pb-3 px-4 font-semibold capitalize transition-all ${
                activeTab === tab
                  ? 'text-primary-400 border-b-2 border-primary-500'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              {tab === 'members' && <Shield className="w-4 h-4 inline mr-2" />}
              {tab}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {activeTab === 'expenses' && (
          <div className="card">
            <h3 className="text-xl font-bold text-white mb-4">Expenses</h3>
            {expensesList.length === 0 ? (
              <p className="text-gray-400 text-center py-8">No expenses yet</p>
            ) : (
              <div className="space-y-3">
                {expensesList.map(expense => (
                  <div key={expense.id} className="bg-gray-700 rounded-lg p-4 flex justify-between items-start">
                    <div className="flex-1">
                      <h4 className="text-white font-semibold">{expense.description}</h4>
                      <p className="text-gray-400 text-sm mt-1">
                        Paid by {expense.payer_name} • {new Date(expense.expense_date).toLocaleDateString()}
                      </p>
                      <p className="text-gray-400 text-sm">
                        Split: {expense.split_mode} among {expense.splits.length} people
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xl font-bold text-primary-500">${expense.amount.toFixed(2)}</span>
                      <button
                        onClick={() => handleDeleteExpense(expense.id)}
                        className="text-red-500 hover:text-red-400"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'members' && (
          <div className="card-glow">
            <div className="flex justify-between items-center mb-6">
              <div>
                <h3 className="text-2xl font-bold text-white mb-1">Group Members</h3>
                <p className="text-gray-400 text-sm">Admin and members with access to this group</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-gray-400">
                  {membersList.filter(m => m.role === 'member').length} / 3 members
                </span>
                <button
                  onClick={() => setShowAddMember(true)}
                  className="btn-primary flex items-center gap-2"
                  disabled={membersList.filter(m => m.role === 'member').length >= 3}
                >
                  <UserPlus className="w-4 h-4" />
                  Add Member
                </button>
              </div>
            </div>
            
            {membersList.length === 0 ? (
              <p className="text-gray-400 text-center py-8">No members yet</p>
            ) : (
              <div className="space-y-3">
                {membersList.map(member => (
                  <div key={member.id || member.user_id} className="bg-dark-900/50 border border-gray-800 rounded-xl p-4 flex justify-between items-center hover:border-primary-900 transition-all">
                    <div className="flex items-center gap-4">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-white font-bold text-lg ${
                        member.role === 'admin' 
                          ? 'bg-gradient-to-br from-primary-600 to-primary-800 shadow-glow' 
                          : 'bg-gradient-to-br from-gray-700 to-gray-800'
                      }`}>
                        {member.role === 'admin' ? (
                          <Crown className="w-6 h-6" />
                        ) : (
                          member.user.name.charAt(0).toUpperCase()
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-white font-semibold text-lg">{member.user.name}</h4>
                          {member.role === 'admin' && (
                            <span className="px-2 py-0.5 bg-primary-600/20 border border-primary-600/30 rounded-full text-xs font-semibold text-primary-400">
                              Admin
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-gray-400 text-sm mt-1">
                          <Mail className="w-3 h-3" />
                          {member.user.email}
                        </div>
                        {member.joined_at && (
                          <p className="text-gray-500 text-xs mt-1">
                            Joined {new Date(member.joined_at).toLocaleDateString()}
                          </p>
                        )}
                      </div>
                    </div>
                    {member.role === 'member' && (
                      <button
                        onClick={() => handleRemoveMember(member.id, member.user.name)}
                        className="text-gray-600 hover:text-red-400 p-2 hover:bg-red-500/10 rounded-lg transition-all"
                        title="Remove member"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'balances' && (
          <div className="card">
            <h3 className="text-xl font-bold text-white mb-4">Balances</h3>
            {balanceData?.balances && balanceData.balances.length > 0 ? (
              <div className="space-y-3">
                {balanceData.balances.map(balance => (
                  <div key={balance.memberId} className="bg-gray-700 rounded-lg p-4">
                    <div className="flex justify-between items-center">
                      <h4 className="text-white font-semibold">{balance.memberName}</h4>
                      <span className={`text-xl font-bold ${balance.balance >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                        {balance.balance >= 0 ? '+' : ''} ${balance.balance.toFixed(2)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-4 mt-2 text-sm">
                      <div>
                        <span className="text-gray-400">Paid:</span>
                        <span className="text-white ml-2">${balance.paid.toFixed(2)}</span>
                      </div>
                      <div>
                        <span className="text-gray-400">Owed:</span>
                        <span className="text-white ml-2">${balance.owed.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-gray-400 text-center py-8">No balance data available</p>
            )}
          </div>
        )}

        {activeTab === 'settlements' && (
          <div className="card">
            <h3 className="text-xl font-bold text-white mb-4">Suggested Settlements</h3>
            {balanceData?.settlements && balanceData.settlements.length > 0 ? (
              <div className="space-y-3">
                {balanceData.settlements.map((settlement, idx) => (
                  <div key={idx} className="bg-gray-700 rounded-lg p-4 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="bg-red-500/20 text-red-500 px-3 py-1 rounded">{settlement.from}</div>
                      <span className="text-gray-400">→</span>
                      <div className="bg-green-500/20 text-green-500 px-3 py-1 rounded">{settlement.to}</div>
                    </div>
                    <span className="text-xl font-bold text-white">${settlement.amount.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-gray-400 text-center py-8">All settled up! 🎉</p>
            )}
          </div>
        )}
      </div>

      {/* Add Member Modal */}
      {showAddMember && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="glass-card max-w-md w-full p-8">
            <div className="mb-6">
              <div className="flex items-center gap-2 mb-2">
                <Shield className="w-6 h-6 text-primary-500" />
                <h3 className="text-2xl font-bold text-white">Add Member</h3>
              </div>
              <p className="text-gray-400 text-sm">Add a user to join this group</p>
            </div>
            
            <form onSubmit={handleAddMember}>
              <div className="mb-6">
                <label className="label">
                  <User className="w-4 h-4 inline mr-2" />
                  Member Name
                </label>
                <input
                  type="text"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  className="input"
                  placeholder="Enter member name"
                  required
                  autoFocus
                />
                <p className="text-gray-400 text-sm mt-2">
                  {membersList.filter(m => m.role === 'member').length}/3 members added (+ 1 admin)
                </p>
              </div>
              <div className="flex gap-3">
                <button type="submit" className="btn-primary flex-1">
                  <UserPlus className="w-4 h-4 inline mr-2" />
                  Add Member
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddMember(false)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Expense Modal */}
      {showAddExpense && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="card max-w-2xl w-full my-8">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-2xl font-bold text-white">Add Expense</h3>
              <button
                onClick={() => setShowMintSense(!showMintSense)}
                className="text-purple-400 hover:text-purple-300 flex items-center gap-2"
              >
                <Sparkles className="w-5 h-5" />
                {showMintSense ? 'Hide' : 'Use'} AI
              </button>
            </div>

            {showMintSense && (
              <div className="mb-6">
                <MintSense
                  groupId={Number(id)}
                  participants={membersList.map(m => ({ id: m.user_id, name: m.user.name }))}
                  onExpenseParsed={handleMintSenseParsed}
                />
              </div>
            )}

            <form onSubmit={handleAddExpense} className="space-y-4">
              <div>
                <label className="label">Description</label>
                <input
                  type="text"
                  value={expenseForm.description}
                  onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                  className="input"
                  placeholder="e.g., Dinner"
                  required
                />
              </div>
              <div>
                <label className="label">Amount</label>
                <input
                  type="number"
                  step="0.01"
                  value={expenseForm.amount}
                  onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                  className="input"
                  placeholder="0.00"
                  required
                />
              </div>
              <div>
                <label className="label">Paid by</label>
                <select
                  value={expenseForm.payer_id}
                  onChange={(e) => setExpenseForm({ ...expenseForm, payer_id: e.target.value })}
                  className="input"
                  required
                >
                  <option value="">Select payer</option>
                  {membersList.map(m => (
                    <option key={m.user_id} value={m.user_id}>{m.user.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Date</label>
                <input
                  type="date"
                  value={expenseForm.expense_date}
                  onChange={(e) => setExpenseForm({ ...expenseForm, expense_date: e.target.value })}
                  className="input"
                  required
                />
              </div>
              <div>
                <label className="label">Split Mode</label>
                <select
                  value={expenseForm.split_mode}
                  onChange={(e) => setExpenseForm({ ...expenseForm, split_mode: e.target.value as any })}
                  className="input"
                >
                  <option value="equal">Equal Split</option>
                  <option value="custom">Custom Amounts</option>
                  <option value="percentage">Percentage Split</option>
                </select>
              </div>

              {/* Custom Split Amounts */}
              {expenseForm.split_mode === 'custom' && (
                <div className="bg-gray-700/50 rounded-lg p-4">
                  <label className="label mb-3">Custom Split Amounts</label>
                  {membersList.map(m => (
                    <div key={m.user_id} className="flex items-center gap-3 mb-2">
                      <span className="text-white w-32">{m.user.name}</span>
                      <input
                        type="number"
                        step="0.01"
                        value={expenseForm.customSplits[m.user_id] || ''}
                        onChange={(e) => setExpenseForm({
                          ...expenseForm,
                          customSplits: { ...expenseForm.customSplits, [m.user_id]: e.target.value }
                        })}
                        className="input flex-1"
                        placeholder="0.00"
                      />
                    </div>
                  ))}
                  <p className="text-gray-400 text-sm mt-2">
                    Total: ${Object.values(expenseForm.customSplits).reduce((sum, val) => sum + (parseFloat(val) || 0), 0).toFixed(2)}
                  </p>
                </div>
              )}

              {/* Percentage Splits */}
              {expenseForm.split_mode === 'percentage' && (
                <div className="bg-gray-700/50 rounded-lg p-4">
                  <label className="label mb-3">Percentage Split</label>
                  {membersList.map(m => (
                    <div key={m.user_id} className="flex items-center gap-3 mb-2">
                      <span className="text-white w-32">{m.user.name}</span>
                      <input
                        type="number"
                        step="0.1"
                        value={expenseForm.percentageSplits[m.user_id] || ''}
                        onChange={(e) => setExpenseForm({
                          ...expenseForm,
                          percentageSplits: { ...expenseForm.percentageSplits, [m.user_id]: e.target.value }
                        })}
                        className="input flex-1"
                        placeholder="0.0"
                      />
                      <span className="text-gray-400">%</span>
                    </div>
                  ))}
                  <p className="text-gray-400 text-sm mt-2">
                    Total: {Object.values(expenseForm.percentageSplits).reduce((sum, val) => sum + (parseFloat(val) || 0), 0).toFixed(1)}%
                  </p>
                </div>
              )}

              <div className="flex gap-3">
                <button type="submit" className="btn-primary flex-1">Add Expense</button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddExpense(false);
                    setShowMintSense(false);
                  }}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* AI Summary Modal */}
      {showSummary && aiSummary && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="card max-w-3xl w-full my-8">
            <div className="flex justify-between items-start mb-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-6 h-6 text-purple-400" />
                <h3 className="text-2xl font-bold text-white">AI-Generated Summary</h3>
              </div>
              <button
                onClick={() => setShowSummary(false)}
                className="text-gray-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              {/* Summary Text */}
              <div className="bg-gray-700/50 rounded-lg p-4">
                <pre className="text-gray-300 whitespace-pre-wrap font-mono text-sm">
                  {aiSummary.summary_text}
                </pre>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-gradient-to-br from-blue-900/30 to-blue-800/30 rounded-lg p-4">
                  <p className="text-gray-400 text-sm">Total Expenses</p>
                  <p className="text-2xl font-bold text-white">{aiSummary.total_expenses}</p>
                </div>
                <div className="bg-gradient-to-br from-green-900/30 to-green-800/30 rounded-lg p-4">
                  <p className="text-gray-400 text-sm">Total Spent</p>
                  <p className="text-2xl font-bold text-white">${aiSummary.total_spent.toFixed(2)}</p>
                </div>
                <div className="bg-gradient-to-br from-purple-900/30 to-purple-800/30 rounded-lg p-4">
                  <p className="text-gray-400 text-sm">Per Person</p>
                  <p className="text-2xl font-bold text-white">${aiSummary.average_per_person.toFixed(2)}</p>
                </div>
                <div className="bg-gradient-to-br from-pink-900/30 to-pink-800/30 rounded-lg p-4">
                  <p className="text-gray-400 text-sm">Top Spender</p>
                  <p className="text-xl font-bold text-white">{aiSummary.top_spender?.name || 'N/A'}</p>
                </div>
              </div>

              {/* Participants Breakdown */}
              <div className="bg-gray-700/50 rounded-lg p-4">
                <h4 className="text-lg font-semibold text-white mb-3">Participant Breakdown</h4>
                <div className="space-y-2">
                  {aiSummary.participants?.map((p: any, idx: number) => (
                    <div key={idx} className="flex justify-between items-center py-2 border-b border-gray-600 last:border-0">
                      <span className="text-white font-medium">{p.name}</span>
                      <div className="flex items-center gap-4">
                        <span className="text-gray-400 text-sm">Paid: ${p.paid.toFixed(2)}</span>
                        <span className={`font-bold ${p.balance >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                          {p.balance >= 0 ? '+' : ''}${p.balance.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-3">
                <button
                  onClick={exportSummary}
                  className="btn-primary flex items-center gap-2 flex-1"
                >
                  <Download className="w-4 h-4" />
                  Export Summary
                </button>
                <button
                  onClick={() => setShowSummary(false)}
                  className="btn-secondary flex-1"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
