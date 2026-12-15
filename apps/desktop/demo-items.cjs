// A persistent, user-owned preview. Test cleanup must not remove this directory.
const fs = require('node:fs'), path = require('node:path');
(async () => {
  const workbench = process.argv.includes('workbench');
  const root = path.resolve(__dirname, '.cache/manual-preview', workbench ? 'next002-dense-workbench' : 'next002-dense');
  const file = path.join(root, 'workspace.json');
  if (!fs.existsSync(file)) {
    const { workspaceFromStorage } = await import('./src/workspace/workspace-format.mjs');
    const values = new Map();
    const storage = { get length() { return values.size; }, key: i => [...values.keys()][i], getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,String(v)), removeItem: k => values.delete(k) };
    storage.setItem('jiwei-desktop-skeleton-v1', JSON.stringify({schemaVersion:1,skeleton:workbench?'workbench':'loom',loomLayout:'jingwei'}));
    storage.setItem('jiwei-desktop-developer-mode','true');
    const { loadWorkbenchExamples } = await import('./src/shell/workbench-data.mjs');
    loadWorkbenchExamples(storage,'items');
    fs.mkdirSync(root,{recursive:true});
    fs.writeFileSync(file,JSON.stringify(workspaceFromStorage(storage),null,2),'utf8');
  }
  const env = {...process.env,JEEWEAVE_DATA_DIR:root};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawn(require('electron'),[path.join(__dirname,'main.cjs')],{
    stdio:'inherit',windowsHide:false,
    env
  });
  child.on('error',error=>{console.error(error);process.exitCode=1;});
  console.log('Preview PID: '+child.pid+'; data: '+root+'; open 事项.');
  await new Promise(resolve => child.once('close', resolve));
})().catch(error=>{console.error(error);process.exitCode=1;});
