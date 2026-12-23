// Run an existing acceptance command with optional encrypted repository test credentials.
// Individual secret variables remain supported; credential values are never written to disk.
import { spawnSync } from 'node:child_process';
const roles = ['BD','RS','ADMIN','RS_INTAKE','RS_LEAD','RS_INSPECTOR','RS_LEGAL','RS_DECIDER','RS_RELEASER','CLIENT','FOREIGN_CLIENT'];
const allowed = new Set(roles.flatMap(role => ['EMAIL','PASSWORD'].map(field => 'OWBD_TEST_'+role+'_'+field)));
const env={...process.env};
const config=env.OWBD_SYNTHETIC_TEST_CONFIG;
delete env.OWBD_SYNTHETIC_TEST_CONFIG;
if(config){
  try{
    const values=JSON.parse(config);
    if(!values || Array.isArray(values) || typeof values!=='object' ||
      Object.keys(values).some(k=>!allowed.has(k)) ||
      Object.entries(values).some(([k,v])=>typeof v!=='string'||!v||/[\\r\\n]/.test(v))){ throw Error(); }
    for(const [key,value] of Object.entries(values)){
      if(process.env.GITHUB_ACTIONS==='true')console.log('::add-mask::'+value.replaceAll('%','%25'));
      if(!env[key])env[key]=value;
    }
  }catch{console.error('Invalid synthetic acceptance credential configuration');process.exit(2);}
}
const [command,...args]=process.argv.slice(2);
if(!command)process.exit(2);
const result=spawnSync(command,args,{env,stdio:'inherit',shell:false});
process.exit(result.status??1);
