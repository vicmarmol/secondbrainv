import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export const getTestAccounts = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const role = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
 if (role.error || !role.data) throw new Error('Solo el administrador puede ver las cuentas de prueba.');
 const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
 const [users, marks, approvals] = await Promise.all([
  supabaseAdmin.from('user_roles').select('user_id').eq('role', 'user'),
  supabaseAdmin.from('test_accounts').select('user_id'),
  supabaseAdmin.from('user_approvals').select('user_id,status'),
 ]);
 if (users.error || marks.error || approvals.error) throw new Error('No se han podido cargar las cuentas.');
 const marked = new Set((marks.data ?? []).map(m => m.user_id));
 const list = await Promise.all((users.data ?? []).map(async u => {
  const r = await supabaseAdmin.auth.admin.getUserById(u.user_id);
  return { userId: u.user_id, email: r.data.user?.email ?? 'Sin correo', isTest: marked.has(u.user_id), status: approvals.data?.find(a => a.user_id === u.user_id)?.status ?? 'pendiente' };
 }));
 return list.sort((a, b) => a.email.localeCompare(b.email));
});

export const setTestAccount = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator(z.object({ userId: z.string().uuid(), isTest: z.boolean() }))
 .handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc('set_test_account', { target_user: data.userId, is_test: data.isTest });
  if (error) throw new Error('No se ha podido cambiar la cuenta.');
  return { ok: true };
 });

export const resetTestAccount = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator(z.object({ userId: z.string().uuid(), finalState: z.enum(['pendiente', 'aprobado']) }))
 .handler(async ({ context, data }) => {
  // The RPC re-checks admin caller, non-admin target and test flag, and logs the reset.
  const { error } = await context.supabase.rpc('reset_test_account', { target_user: data.userId, final_state: data.finalState });
  if (error) throw new Error('No se ha podido reiniciar la cuenta. Comprueba que está marcada como de prueba.');
  return { ok: true };
 });
