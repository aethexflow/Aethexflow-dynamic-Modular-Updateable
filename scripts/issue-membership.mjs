import {randomBytes,randomUUID,createHash} from 'node:crypto';
const [tier,limitRaw,daysRaw]=process.argv.slice(2);
const limit=Number(limitRaw),days=Number(daysRaw);
if(!['creator','pro','enterprise'].includes(tier)||!Number.isSafeInteger(limit)||limit<1||limit>100000||!Number.isSafeInteger(days)||days<1||days>3650){console.error('Usage: node scripts/issue-membership.mjs <creator|pro|enterprise> <daily AI allowance> <days>');process.exit(1);}
const code=randomBytes(32).toString('base64url'),hash=createHash('sha256').update(code).digest('hex'),id=randomUUID(),expires=Date.now()+days*86400000;
console.log('PRIVATE ACCESS CODE (send securely): '+code);
console.log("INSERT INTO af_memberships(id,access_hash,tier,daily_ai_limit,expires_at) VALUES ('"+id+"','"+hash+"','"+tier+"',"+limit+","+expires+");");
