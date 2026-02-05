import React, { useState } from 'react';
import { Sparkles, Loader2 } from 'lucide-react';
import { mintsense } from '../api';

interface MintSenseProps {
  groupId: number;
  participants: any[];
  onExpenseParsed: (expense: any) => void;
}

export const MintSense: React.FC<MintSenseProps> = ({ groupId, onExpenseParsed }) => {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);

  const handleParse = async () => {
    if (!text.trim()) return;

    setLoading(true);
    try {
      const response = await mintsense.parse({ text, group_id: groupId });
      setResult(response.data);
      
      // Auto-fill the expense form
      if (response.data.parsed) {
        onExpenseParsed({
          description: response.data.parsed.description,
          amount: response.data.parsed.amount.toString(),
          payer_id: response.data.parsed.suggested_payer_id || '',
          category: response.data.parsed.category
        });
      }
    } catch (error) {
      console.error('Failed to parse expense:', error);
    } finally {
      setLoading(false);
    }
  };

  const examples = [
    "I paid $50 for dinner",
    "Alice spent $120 on groceries",
    "Bob paid 80 dollars for uber ride",
    "Lunch cost $45 yesterday"
  ];

  return (
    <div className="bg-gradient-to-br from-purple-900/20 to-pink-900/20 rounded-lg p-4 border border-purple-500/30">
      <div className="flex items-center gap-2 mb-3">
        <Sparkles className="w-5 h-5 text-purple-400" />
        <h3 className="text-lg font-semibold text-white">MintSense AI</h3>
        <span className="text-xs bg-purple-500/20 text-purple-300 px-2 py-1 rounded-full">Beta</span>
      </div>
      
      <p className="text-gray-400 text-sm mb-3">
        Describe your expense in natural language, and I'll parse it for you!
      </p>

      <div className="space-y-3">
        <div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full px-3 py-2 bg-gray-700/50 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none"
            placeholder="e.g., I paid $50 for dinner with Alice and Bob"
            rows={3}
          />
        </div>

        <button
          onClick={handleParse}
          disabled={loading || !text.trim()}
          className="w-full btn-primary bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Analyzing...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              Parse Expense
            </>
          )}
        </button>

        {result && (
          <div className="bg-gray-700/50 rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-gray-400 text-sm">Confidence</span>
              <div className="flex items-center gap-2">
                <div className="w-24 h-2 bg-gray-600 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-gradient-to-r from-purple-500 to-pink-500 transition-all"
                    style={{ width: `${result.parsed.confidence * 100}%` }}
                  />
                </div>
                <span className="text-white text-sm font-medium">
                  {Math.round(result.parsed.confidence * 100)}%
                </span>
              </div>
            </div>
            
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>
                <span className="text-gray-400">Description:</span>
                <p className="text-white font-medium">{result.parsed.description}</p>
              </div>
              <div>
                <span className="text-gray-400">Amount:</span>
                <p className="text-white font-medium">${result.parsed.amount.toFixed(2)}</p>
              </div>
              {result.parsed.category && (
                <div>
                  <span className="text-gray-400">Category:</span>
                  <p className="text-white font-medium capitalize">{result.parsed.category}</p>
                </div>
              )}
              {result.parsed.suggested_payer_name && (
                <div>
                  <span className="text-gray-400">Payer:</span>
                  <p className="text-white font-medium">{result.parsed.suggested_payer_name}</p>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-gray-700">
          <p className="text-gray-500 text-xs mb-2">Try these examples:</p>
          <div className="flex flex-wrap gap-2">
            {examples.map((example, idx) => (
              <button
                key={idx}
                onClick={() => setText(example)}
                className="text-xs bg-gray-700/50 hover:bg-gray-700 text-gray-300 px-2 py-1 rounded transition-colors"
              >
                {example}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
