import supabase from './db.js';

// Helper functions to bridge SQLite-style queries to Supabase

export async function query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  // This is a simplified helper. In production, you'd parse SQL and convert to Supabase queries
  // For now, this throws an error to remind us to use Supabase methods directly
  throw new Error('Direct SQL queries not supported with Supabase. Use Supabase query methods instead.');
}

export async function get<T = any>(table: string, id: number): Promise<T | null> {
  const { data, error } = await supabase
    .from(table)
    .select('*')
    .eq('id', id)
    .single();
  
  if (error && error.code !== 'PGRST116') throw error; // PGRST116 = not found
  return data as T;
}

export async function getAll<T = any>(table: string, filters?: Record<string, any>): Promise<T[]> {
  let query = supabase.from(table).select('*');
  
  if (filters) {
    Object.entries(filters).forEach(([key, value]) => {
      query = query.eq(key, value);
    });
  }
  
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as T[];
}

export async function insert<T = any>(table: string, values: Record<string, any>): Promise<T> {
  const { data, error } = await supabase
    .from(table)
    .insert(values)
    .select()
    .single();
  
  if (error) throw error;
  return data as T;
}

export async function update<T = any>(table: string, id: number, values: Record<string, any>): Promise<T> {
  const { data, error } = await supabase
    .from(table)
    .update(values)
    .eq('id', id)
    .select()
    .single();
  
  if (error) throw error;
  return data as T;
}

export async function deleteRow(table: string, id: number): Promise<void> {
  const { error } = await supabase
    .from(table)
    .delete()
    .eq('id', id);
  
  if (error) throw error;
}

export async function count(table: string, filters?: Record<string, any>): Promise<number> {
  let query = supabase.from(table).select('*', { count: 'exact', head: true });
  
  if (filters) {
    Object.entries(filters).forEach(([key, value]) => {
      query = query.eq(key, value);
    });
  }
  
  const { count, error } = await query;
  if (error) throw error;
  return count || 0;
}

export { supabase };
