const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createGoogleDrive } = require('../electron/googleDrive.cjs');
const { createBackupService } = require('../electron/backupService.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

test('native Picker uses Desktop OAuth and rejects wrong state and multiple IDs before token exchange', async () => {
  let picked = 'folder-id';
  let exchanges = 0;
  let challenge;
  const drive = createGoogleDrive({clientId: 'desktop', async openExternal(url) {
    const auth = new URL(url).searchParams;
    assert.equal(auth.get('scope'), 'https://www.googleapis.com/auth/drive.file');
    assert.equal(auth.get('prompt'), 'consent');
    assert.equal(auth.get('trigger_onepick'), 'true');
    assert.equal(auth.get('allow_folder_selection'), 'true');
    assert.equal(auth.get('code_challenge_method'), 'S256');
    challenge = auth.get('code_challenge');
    const endpoint = auth.get('redirect_uri');
    assert.equal((await fetch(endpoint+'/?state=invalid&code=fixture')).status, 400);
    await fetch(endpoint+'/?'+new URLSearchParams({state:auth.get('state'),code:'fixture',picked_file_ids:picked}));
  }, async fetcher(_url, options) {
    exchanges++;
    assert.equal(require('node:crypto').createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'), challenge);
    return Response.json({access_token:'access',refresh_token:'refresh',scope:'https://www.googleapis.com/auth/drive.file',expires_in:3600});
  }});
  assert.deepEqual(await drive.pickFolder(), {refresh:'refresh',id:'folder-id'});
  picked = 'one,two';
  await assert.rejects(drive.pickFolder(), /tepat satu/);
  assert.equal(exchanges, 1);
});

test('folder setup requires consent, rejects account changes and reuses reservation after restart', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(),'acs-picker-test-'));
  t.after(() => fs.rm(directory,{recursive:true,force:true}));
  let refresh = 'selected';
  let productId;
  let backupId;
  let allocations = 0;
  let interrupt = true;
  const attempts = [];
  const drive = {
    configured:true, authorize:async()=> 'existing', getAccountId:async r=>r==='different'?'wrong':'same',
    pickFolder:async()=>({refresh,id:'root-id'}),
    planDirectory:async()=>({rootId:'root-id',productId,backupId}),
    async createChild(_refresh,parentId,_name,role,id) {
      attempts.push({parentId, role, id});
      if (interrupt) { interrupt=false; throw new Error('offline'); }
      if (role==='product') productId=id; else backupId=id;
      return id;
    },
    allocate:async()=> 'reserved-'+ ++allocations,
    planFromSelection() {return this.planDirectory();},
    bindDirectory:async(_refresh,id)=>({rootId:'root-id',accountId:'same',productId,backupId:id})
  };
  const safeStorage = {isEncryptionAvailable:()=>true,encryptString:x=>Buffer.from(x),decryptString:x=>x.toString()};
  const start = ()=>createBackupService({directory,drive,safeStorage,storage:{},dialogs:{}});
  const first=start(); await first.initialize(); await first.connect();
  refresh='different';
  await assert.rejects(first.pickDirectory(), /sedang terhubung/);
  refresh='selected';
  assert.deepEqual(await first.pickDirectory(),{needsCreation:true});
  await assert.rejects(first.confirmDirectory(false),/Konfirmasi/);
  assert.equal(allocations,0);
  await assert.rejects(first.confirmDirectory(true),/offline/);
  first.stop();
  const second=start(); await second.initialize(); await second.pickDirectory();
  await second.confirmDirectory(true);
  assert.deepEqual(attempts.map(x=>x.id),['reserved-1','reserved-1','reserved-2']);
  assert.equal(second.status().directoryConfigured,true);
  second.stop();
});

test('creation verifies the reserved folder after conflict and rejects mismatched metadata', async () => {
  let post;
  let app = 'alco-creative-system';
  const drive = createGoogleDrive({clientId:'desktop', async fetcher(target, options) {
    const url = new URL(target);
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({access_token:'fixture',expires_in:3600});
    if (options.method === 'POST') {
      post = JSON.parse(options.body);
      return new Response(null,{status:409});
    }
    return Response.json({id:'reserved',name:'Backups',parents:['product'],mimeType:'application/vnd.google-apps.folder',
      isAppAuthorized:true,capabilities:{canAddChildren:true},properties:{alcoAppId:app,alcoDirectory:'backups'}});
  }});
  assert.equal(await drive.createChild('grant','product','Backups','backups','reserved'),'reserved');
  assert.equal(post.id,'reserved');
  assert.deepEqual(post.parents,['product']);
  app = 'other-product';
  await assert.rejects(drive.createChild('grant','product','Backups','backups','reserved'),/Metadata/);
});
