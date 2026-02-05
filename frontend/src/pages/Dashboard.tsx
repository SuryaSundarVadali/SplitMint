import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { groups } from '../api';
import { Plus, Users, DollarSign, LogOut, Trash2, TrendingUp, Wallet, ArrowUpRight } from 'lucide-react';

interface Group {
  id: number;
  name: string;
  participant_count: number;
  total_spent: number;
  created_at: string;
}

export const Dashboard: React.FC = () => {
  const { user, logout } = useAuth();
  const [groupsList, setGroupsList] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');

  useEffect(() => {
    loadGroups();
  }, []);

  const loadGroups = async () => {
    try {
      const response = await groups.getAll();
      setGroupsList(response.data.groups);
    } catch (error) {
      console.error('Failed to load groups:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await groups.create({ name: newGroupName });
      setNewGroupName('');
      setShowCreateModal(false);
      loadGroups();
    } catch (error) {
      console.error('Failed to create group:', error);
    }
  };

  const handleDeleteGroup = async (e: React.MouseEvent, groupId: number, groupName: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (confirm(`Are you sure you want to delete "${groupName}"? This will delete all participants and expenses in this group.`)) {
      try {
        await groups.delete(groupId);
        loadGroups();
      } catch (error) {
        alert('Failed to delete group');
        console.error('Failed to delete group:', error);
      }
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-dark-950 via-dark-850 to-dark-900 relative overflow-hidden">
      {/* Animated background effects */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 right-1/4 w-96 h-96 bg-primary-600/5 rounded-full blur-3xl animate-float"></div>
        <div className="absolute bottom-1/3 left-1/3 w-96 h-96 bg-accent-pink/5 rounded-full blur-3xl animate-float" style={{ animationDelay: '2s' }}></div>
      </div>

      {/* Header */}
      <header className="relative bg-dark-900/50 border-b border-gray-800/50 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 py-5 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <div className="relative">
              <div className="absolute inset-0 bg-gradient-to-r from-primary-600 to-accent-pink blur-md opacity-50"></div>
              <div className="relative bg-gradient-to-br from-primary-600 to-primary-800 p-3 rounded-xl shadow-glow">
                <DollarSign className="w-7 h-7 text-white" />
              </div>
            </div>
            <div>
              <h1 className="text-3xl font-black text-white">
                Split<span className="gradient-text">Mint</span>
              </h1>
              <p className="text-sm text-gray-400 font-medium">Welcome back, <span className="text-primary-400">{user?.name}</span></p>
            </div>
          </div>
          <button onClick={logout} className="btn-secondary flex items-center gap-2">
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative max-w-7xl mx-auto px-4 py-8">
        {/* Stats Overview */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="stat-card">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-gray-400 text-sm font-semibold mb-1">Total Groups</p>
                <p className="text-4xl font-black text-white mb-2">{groupsList.length}</p>
                <p className="text-xs text-primary-400 font-medium">Active portfolios</p>
              </div>
              <div className="bg-gradient-to-br from-primary-600/20 to-primary-800/20 p-3 rounded-xl">
                <Wallet className="w-8 h-8 text-primary-400" />
              </div>
            </div>
          </div>

          <div className="stat-card">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-gray-400 text-sm font-semibold mb-1">Total Spent</p>
                <p className="text-4xl font-black text-white mb-2">
                  ${groupsList.reduce((sum, g) => sum + g.total_spent, 0).toFixed(2)}
                </p>
                <p className="text-xs text-accent-cyan font-medium">Across all groups</p>
              </div>
              <div className="bg-gradient-to-br from-accent-cyan/20 to-accent-cyan/10 p-3 rounded-xl">
                <DollarSign className="w-8 h-8 text-accent-cyan" />
              </div>
            </div>
          </div>

          <div className="stat-card">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-gray-400 text-sm font-semibold mb-1">Active Members</p>
                <p className="text-4xl font-black text-white mb-2">
                  {groupsList.reduce((sum, g) => sum + g.participant_count, 0)}
                </p>
                <p className="text-xs text-accent-pink font-medium">Total participants</p>
              </div>
              <div className="bg-gradient-to-br from-accent-pink/20 to-accent-pink/10 p-3 rounded-xl">
                <Users className="w-8 h-8 text-accent-pink" />
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-between items-center mb-6">
          <div>
            <h2 className="text-3xl font-black text-white mb-1">Your Groups</h2>
            <p className="text-gray-400 text-sm">Manage your expense groups</p>
          </div>
          <button
            onClick={() => setShowCreateModal(true)}
            className="btn-primary flex items-center gap-2"
          >
            <Plus className="w-5 h-5" />
            Create Group
          </button>
        </div>

        {loading ? (
          <div className="text-center py-12">
            <div className="w-16 h-16 border-4 border-primary-600/30 border-t-primary-600 rounded-full animate-spin mx-auto mb-4"></div>
            <p className="text-gray-400">Loading your groups...</p>
          </div>
        ) : groupsList.length === 0 ? (
          <div className="text-center py-16">
            <div className="bg-gradient-to-br from-dark-850 to-dark-900 rounded-3xl p-12 border border-gray-800 max-w-md mx-auto">
              <div className="bg-gradient-to-br from-primary-600/20 to-primary-800/20 w-20 h-20 rounded-2xl flex items-center justify-center mx-auto mb-6">
                <Users className="w-10 h-10 text-primary-400" />
              </div>
              <h3 className="text-2xl font-bold text-white mb-3">No groups yet</h3>
              <p className="text-gray-400 mb-6">Create your first group to start tracking and splitting expenses</p>
              <button onClick={() => setShowCreateModal(true)} className="btn-primary">
                <Plus className="w-5 h-5 inline mr-2" />
                Create Your First Group
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {groupsList.map((group) => (
              <Link
                key={group.id}
                to={`/group/${group.id}`}
                className="group relative block"
              >
                <div className="card-glow h-full cursor-pointer transform transition-all duration-300 hover:scale-105">
                  <div className="flex justify-between items-start mb-4">
                    <div className="flex-1">
                      <h3 className="text-xl font-bold text-white mb-1 group-hover:text-primary-400 transition-colors">
                        {group.name}
                      </h3>
                      <p className="text-xs text-gray-500">
                        Created {new Date(group.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <button
                      onClick={(e) => handleDeleteGroup(e, group.id, group.name)}
                      className="text-gray-600 hover:text-red-400 transition-colors p-2 hover:bg-red-500/10 rounded-lg"
                      title="Delete group"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                  
                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-3 bg-dark-900/50 rounded-xl border border-gray-800">
                      <span className="flex items-center gap-2 text-gray-300">
                        <Users className="w-4 h-4 text-primary-400" />
                        <span className="text-sm font-medium">Participants</span>
                      </span>
                      <span className="text-lg font-bold text-white">{group.participant_count}</span>
                    </div>
                    
                    <div className="flex items-center justify-between p-3 bg-gradient-to-r from-primary-900/20 to-accent-pink/10 rounded-xl border border-primary-800/30">
                      <span className="flex items-center gap-2 text-gray-300">
                        <TrendingUp className="w-4 h-4 text-accent-cyan" />
                        <span className="text-sm font-medium">Total Spent</span>
                      </span>
                      <span className="text-lg font-bold gradient-text">${group.total_spent.toFixed(2)}</span>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-end text-primary-400 text-sm font-semibold group-hover:gap-2 transition-all">
                    View Details
                    <ArrowUpRight className="w-4 h-4 transform group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform" />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>

      {/* Create Group Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="glass-card max-w-md w-full p-8 animate-slide-up">
            <h3 className="text-2xl font-bold text-white mb-6">Create New Group</h3>
            <form onSubmit={handleCreateGroup}>
              <div className="mb-6">
                <label className="label">Group Name</label>
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  className="input"
                  placeholder="e.g., Weekend Trip, Office Lunch"
                  required
                  autoFocus
                />
              </div>
              <div className="flex gap-3">
                <button type="submit" className="btn-primary flex-1">
                  <Plus className="w-4 h-4 inline mr-2" />
                  Create Group
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
