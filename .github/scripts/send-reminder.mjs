/**
 * 看戏去 · 开演提醒（方案 C：自发自收）
 * 由 GitHub Actions 每天定时运行：读取 REMIND_DATA 里的演出清单，
 * 筛选「距离今天 <= leadDays 天且尚未提醒过」的演出，用用户自己的
 * SMTP 邮箱发一封提醒邮件给用户自己。
 *
 * 去重：用 GitHub Actions Cache 保存已提醒的 key（日期+剧名+剧场），
 *       同一场只提醒一次；改了演出时间后 key 变化会重新提醒。
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function bjToday(){
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const g={}; for(const p of parts) g[p.type]=p.value;
  return `${g.year}-${g.month}-${g.day}`;
}
function dayDiff(dateStr, todayStr){
  const a=Date.parse(todayStr+'T00:00:00Z'), b=Date.parse(String(dateStr||'').slice(0,10)+'T00:00:00Z');
  if(isNaN(b)) return null;
  return Math.round((b-a)/86400000);
}

const DATA = process.env.REMIND_DATA || '';
const MAIL_TO = process.env.MAIL_TO || '';
const SMTP_HOST = process.env.SMTP_HOST || '';
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';
const CACHE_FILE = process.env.SENT_CACHE_FILE || '.github/reminder-sent.json';

const missing=[];
if(!DATA) missing.push('REMIND_DATA');
if(!MAIL_TO) missing.push('MAIL_TO');
if(!SMTP_HOST) missing.push('SMTP_HOST');
if(!SMTP_USER) missing.push('SMTP_USER');
if(!SMTP_PASS) missing.push('SMTP_PASS');
if(missing.length){ console.log('提醒未启用：缺少 Secret '+missing.join(', ')+'（配置后自动生效，本次跳过）。'); process.exit(0); }

let payload;
try{ payload=JSON.parse(DATA); }catch(e){ console.error('REMIND_DATA 不是合法 JSON：'+e.message); process.exit(1); }

const leadDays = Math.max(1, Number(payload.leadDays)||1);
const shows = Array.isArray(payload.shows)?payload.shows:[];
const to = MAIL_TO || payload.to || SMTP_USER;
const today = bjToday();

let sent={};
try{ if(fs.existsSync(CACHE_FILE)) sent=JSON.parse(fs.readFileSync(CACHE_FILE,'utf8')); }catch(e){ sent={}; }

const keyOf = s => crypto.createHash('sha1').update(`${(s.date||'').slice(0,16)}|${s.name||''}|${s.theater||''}`).digest('hex').slice(0,16);
const due = shows.filter(s=>{
  const diff=dayDiff(s.date,today);
  if(diff===null || diff<0 || diff>leadDays) return false;
  return !sent[keyOf(s)];
});

if(!due.length){ console.log(`[${today}] 没有需要提醒的演出（未来 ${leadDays} 天内、且未提醒过）。`); process.exit(0); }

due.sort((a,b)=>String(a.date).localeCompare(String(b.date)));
const rows=due.map(s=>{
  const where=[s.city,s.theater].filter(Boolean).map(esc).join(' · ');
  const diff=dayDiff(s.date,today);
  const when=diff===0?'就是今天':(diff===1?'明天':`${diff} 天后`);
  const time=String(s.date||'').slice(11,16);
  const extra=[s.genres?'曲种：'+esc(s.genres):'', s.actors?'演员：'+esc(s.actors):'', s.note?esc(s.note):''].filter(Boolean).join(' · ');
  return `<li style="margin-bottom:14px;line-height:1.7"><b style="font-size:16px">《${esc(s.name)}》</b> · <b>${when}${time?' '+time:''}</b><br>${where?'📍 '+where+'<br>':''}${extra?'<span style="color:#888">'+extra+'</span>':''}</li>`;
}).join('');
const subject=`【看戏去】${due.length} 场演出即将开演（${today}）`;
const html=`<div style="font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;max-width:560px;margin:auto;color:#222">
<h2 style="color:#9b1c1c">🎭 开演提醒</h2>
<p>你好，未来 ${leadDays} 天内你有 <b>${due.length}</b> 场演出，记得安排时间、提前取票：</p>
<ul style="padding-left:20px">${rows}</ul>
<p style="color:#999;font-size:12px;margin-top:24px">此邮件由「看戏去」开演提醒自动发出 · 自发自收 · 同一场演出只提醒一次<br>演出时间有变动时，在网页重新生成清单并更新 GitHub Secret 即可。</p>
</div>`;
const text=due.map(s=>`《${s.name}》 ${s.date} ${[s.city,s.theater].filter(Boolean).join(' · ')}`).join('\n');

const { default: nodemailer } = await import('nodemailer');
const transporter=nodemailer.createTransport({host:SMTP_HOST,port:SMTP_PORT,secure:SMTP_PORT===465,auth:{user:SMTP_USER,pass:SMTP_PASS},connectionTimeout:20000});
try{
  await transporter.sendMail({from:`"看戏去提醒" <${SMTP_USER}>`,to,subject,text,html});
  for(const s of due) sent[keyOf(s)]=today;
  // 只保留最近 200 条，避免缓存无限增长
  const keys=Object.keys(sent); if(keys.length>200){ for(const k of keys.slice(0,keys.length-200)) delete sent[k]; }
  fs.mkdirSync(path.dirname(CACHE_FILE),{recursive:true});
  fs.writeFileSync(CACHE_FILE,JSON.stringify(sent));
  console.log(`[${today}] 已发送 ${due.length} 场提醒至 ${to}：${due.map(s=>s.name).join('、')}`);
}catch(e){ console.error('发送失败：'+(e&&e.message||e)); process.exit(1); }
