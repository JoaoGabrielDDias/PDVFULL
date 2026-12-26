const KEY='ft360-remembered-login-v1';
// Guardamos somente a matrícula por opção explícita; nunca a senha nem o token.
export function readRememberedLogin(storage){
 try{const value=storage.getItem(KEY);return typeof value==='string'?value.trim().slice(0,120):''}catch{return ''}
}
export function saveRememberedLogin(storage,remember,user){
 try{if(remember===true&&typeof user==='string'&&user.trim())storage.setItem(KEY,user.trim().slice(0,120));else storage.removeItem(KEY);return true}catch{return false}
}
