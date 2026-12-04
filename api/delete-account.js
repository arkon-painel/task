'use strict';
const { createClient } = require('@supabase/supabase-js');
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow','POST'); return res.status(405).json({error:'Método não permitido.'}); }
  const token = /^Bearer ([^\s]+)$/.exec(req.headers.authorization || '')?.[1];
  if (!token) return res.status(401).json({error:'Sessão inválida. Entre novamente.'});
  let body = req.body;
  try { if (typeof body === 'string') body = JSON.parse(body); } catch (_) { return res.status(400).json({error:'Dados inválidos.'}); }
  if (!body || body.confirmation !== 'EXCLUIR' || typeof body.password !== 'string' || !body.password || body.password.length > 1024) return res.status(400).json({error:'Confirme a senha e a exclusão.'});
  const {SUPABASE_URL:url,SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:secret} = process.env;
  if (!url || !anon || !secret) return res.status(503).json({error:'Configuração do servidor incompleta.'});
  try {
    const admin=createClient(url,secret,options);
    const {data:identity,error:identityError}=await admin.auth.getUser(token);
    const user=identity?.user;
    if(identityError||!user?.id||!user.email) return res.status(401).json({error:'Sessão inválida. Entre novamente.'});
    // This app uses email/password. Do not bypass MFA for accounts that have enrolled a factor.
    if(user.factors?.some(f=>f.status==='verified')) return res.status(403).json({error:'Conta com autenticação multifator. Solicite a exclusão ao administrador.'});
    const reauth=createClient(url,anon,options);
    const {data:verified,error:verifyError}=await reauth.auth.signInWithPassword({email:user.email,password:body.password});
    if(verifyError||verified?.user?.id!==user.id) return res.status(403).json({error:'Não foi possível confirmar a senha. Confira a senha atual e tente novamente.'});
    // Require migration and safe foreign keys. Never accept a target user ID from the client.
    const {data:ready,error:guardError}=await admin.rpc('arkon_account_deletion_ready');
    if(guardError||ready!==true) return res.status(503).json({error:'Execute o SQL de configuração de conta antes de excluir. Nenhum dado foi apagado.'});
    const {error:deleteError}=await admin.auth.admin.deleteUser(user.id,false);
    if(deleteError) { console.error('Arkon account deletion failed:',deleteError.code || 'auth_error'); return res.status(500).json({error:'Não foi possível excluir a conta. Verifique os registros do Supabase.'}); }
    return res.status(200).json({deleted:true});
  } catch (_) { return res.status(500).json({error:'Falha no processamento da exclusão.'}); }
};
