// WordMaster 3.0 Community Library. Firebase config is supplied separately.
const status=document.getElementById('communityStatus');
const results=document.getElementById('communityResults');
const account=document.getElementById('communityAccount');
const say=s=>{status.textContent=s};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cfg=window.WORDMASTER_FIREBASE_CONFIG;
if(!cfg?.apiKey||!cfg?.projectId){
  status.textContent=vocaT("Topluluk hizmeti henüz etkin değil. Firebase projesi yapılandırılınca burada paylaşılan listeler görünecek.");
}else{
  try{
    const [{initializeApp},{getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut},{getFirestore,collection,addDoc,getDocs,query,where,limit,startAfter,serverTimestamp,doc,getDoc,setDoc,deleteDoc}]=await Promise.all([
      import('https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js')
    ]);
    const app=initializeApp(cfg),auth=getAuth(app),store=getFirestore(app);
    let current=null,items=[],lastPublicDoc=null,morePublic=true,publicLoading=false;window.vocaUser=null;window.vocaReady=false;let generation=0;let pending=Promise.resolve();let timer=null;let lastError='';
    const empty=()=>({categories:[],lists:[],words:[],reviews:[]});
    const personalRef=u=>doc(store,'users',u.uid,'private','vocabulary');
    let queuedSave = null;
    function flush() {
      if (queuedSave) {
        clearTimeout(timer);
        queuedSave();
      }
      return pending;
    }
    window.vocaPrepareLanguageChange = async () => {
      if (bulkSharingBusy) return false;
      if (!timer && lastError) {
        window.vocaCloudSave(JSON.parse(JSON.stringify(window.wordmasterCommunityDb())));
      }
      await flush();
      return !lastError && !timer;
    };
    window.vocaCloudSave=(snapshot)=>{
      if(!current||!window.vocaReady)return;
      const u=current,token=generation;
      if(timer)clearTimeout(timer);
      queuedSave = () => {
        timer = null;
        queuedSave = null;
        pending=pending.catch(()=>{}).then(async()=>{
          if(token!==generation||auth.currentUser?.uid!==u.uid)return;
          await setDoc(personalRef(u),{data:snapshot,updatedAt:serverTimestamp()});
          lastError='';
          status.textContent=vocaT("Kişisel veriler buluta kaydedildi.");
        }).catch(e=>{lastError=e.code||e.message;status.textContent=vocaT("Bulut kaydı başarısız: ")+lastError+vocaT(". Verileri kaybetmemek için oturumu kapatma.")});
      };
      timer = setTimeout(queuedSave, 600);
    };
    onAuthStateChanged(auth,async u=>{
      const token=++generation;
      current=u;window.vocaUser=u;window.vocaReady=false;
      window.vocaDataLoad(empty());
      if(u){
        account.innerHTML=("<span class=\"muted\">"+vocaT("Giriş: "))+esc(u.email)+("</span> <button class=\"btn alt small\" id=\"communityLogout\">"+vocaT("Çıkış")+"</button><p class=\"muted\" id=\"cloudState\">"+vocaT("Kişisel veriler yükleniyor...")+"</p>");
        document.getElementById('communityLogout').onclick=async()=>{
          if(lastError){say(vocaT("Kaydedilemeyen değişiklikler var. Önce bağlantını kontrol et."));return}
          await flush();if(lastError){say(vocaT("Bulut kaydı tamamlanamadı: ")+lastError+vocaT(". Oturum açık tutuldu."));return}await signOut(auth);go('community');
        };
        try{
          const snap=await getDoc(personalRef(u));
          if(token!==generation)return;
          const cloudData=snap.exists()?snap.data().data:empty();
          let recovery=null;
          try{
            const local=JSON.parse(localStorage.getItem('vocalist-clean-v1')||'null');
            if(local&&Array.isArray(local.categories)&&Array.isArray(local.lists)&&Array.isArray(local.words)&&Array.isArray(local.reviews)){
              const cloudListIds=new Set((cloudData?.lists||[]).map(l=>l.id));
              const missing=local.lists.filter(l=>!cloudListIds.has(l.id));
              if(missing.length)recovery={local,missing};
            }
          }catch(e){}
          window.vocaDataLoad(cloudData);
          if(recovery){
            const msg=vocaT("Bu cihazda bulutta bulunmayan ")+recovery.missing.length+vocaT(" liste tespit edildi. Bunları mevcut bulut verilerini silmeden kurtarmak ister misin?");
            if(confirm(msg)){
              const merged=JSON.parse(JSON.stringify(cloudData));
              const categoryIds=new Set(merged.categories.map(c=>c.id));
              const listIds=new Set(merged.lists.map(l=>l.id));
              const wordIds=new Set(merged.words.map(w=>w.id));
              const reviewIds=new Set(merged.reviews.map(r=>r.id).filter(Boolean));
              for(const c of recovery.local.categories)if(!categoryIds.has(c.id)){merged.categories.push(c);categoryIds.add(c.id)}
              for(const l of recovery.local.lists)if(!listIds.has(l.id)){merged.lists.push(l);listIds.add(l.id)}
              for(const w of recovery.local.words){
                const existing=merged.words.find(x=>x.id===w.id)||merged.words.find(x=>x.en.trim().toLowerCase()===w.en.trim().toLowerCase());
                if(existing){existing.listIds=[...new Set([...(existing.listIds||[]),...(w.listIds||[])].filter(id=>listIds.has(id)))]}
                else if(!wordIds.has(w.id)){merged.words.push(w);wordIds.add(w.id)}
              }
              for(const r of recovery.local.reviews)if(r.id&&!reviewIds.has(r.id)){merged.reviews.push(r);reviewIds.add(r.id)}
              window.vocaDataLoad(merged);
              await setDoc(personalRef(u),{data:merged,updatedAt:serverTimestamp()});
              say(vocaT("Yerel listeler kurtarıldı ve buluta kaydedildi."));
              localStorage.removeItem('vocalist-clean-v1');
            }
          }
          window.vocaReady=true;
          document.getElementById('cloudState').textContent=vocaT("Kişisel listelerin ve çalışma geçmişin bulutta saklanır.");
          say(vocaT("Hesap verileri yüklendi."));window.vocaRefreshSharing?.();window.wordmasterCommunityRefreshOwn?.();
        }catch(e){if(token!==generation)return;say(vocaT("Hesap verileri yüklenemedi: ")+(e.code||e.message)+vocaT(". Düzenleme kapalı."));}
      }else{
        window.vocaRefreshSharing?.();
        window.wordmasterCommunityRefreshOwn?.();
        account.innerHTML=("<label class=\"field\"><span>"+vocaT("E-posta")+"</span><input id=\"communityEmail\" type=\"email\" autocomplete=\"email\"></label><label class=\"field\"><span>"+vocaT("Şifre")+"</span><input id=\"communityPassword\" type=\"password\" autocomplete=\"current-password\"></label><div class=\"row\"><button class=\"btn small\" id=\"communityLogin\">"+vocaT("Giriş yap")+"</button><button class=\"btn alt small\" id=\"communitySignup\">"+vocaT("Hesap oluştur")+"</button></div>");
        const credentials=()=>[document.getElementById('communityEmail').value.trim(),document.getElementById('communityPassword').value];
        document.getElementById('communityLogin').onclick=async()=>{try{await signInWithEmailAndPassword(auth,...credentials())}catch(e){say(vocaT("Giriş başarısız: ")+e.code)}};
        document.getElementById('communitySignup').onclick=async()=>{try{await createUserWithEmailAndPassword(auth,...credentials())}catch(e){say(vocaT("Kayıt başarısız: ")+e.code)}};
      }
    });
    const publicCollection=collection(store,'publicLists');
    function categoryKey(name) {
      const normalized = name.normalize('NFKC').trim().replace(/\s+/g, ' ');
      return normalized.toLocaleLowerCase(/[^\x00-\x7F]/.test(normalized) ? 'tr' : 'en');
    }
    function render() {
      const queryText = document.getElementById('communitySearch').value.trim().toLocaleLowerCase('tr');
      const db = window.wordmasterCommunityDb();
      const categoryById = new Map(db.categories.map(category => [category.id, category]));
      const localListById = new Map(db.lists.map(list => [list.id, list]));
      const personalOrder = new Map();
      const personalNames = new Map();
      for (const [index, category] of db.categories.entries()) {
        const key = categoryKey(category.name);
        if (!personalOrder.has(key)) {
          personalOrder.set(key, index);
          personalNames.set(key, category.name);
        }
      }
      const groups = new Map();
      for (const item of items) {
        const ownList = current && item.ownerUid === current.uid && localListById.get(item.localListId);
        const localCategory = ownList && categoryById.get(ownList.categoryId);
        const category = localCategory?.name || item.category || vocaT('Genel');
        const key = categoryKey(category);
        if (!groups.has(key)) groups.set(key, {category:personalNames.get(key) || category, key, newest:0, lists:[]});
        const group = groups.get(key);
        group.newest = Math.max(group.newest, item.createdAt?.toMillis?.() ?? 0);
        const searchable = [item.title, group.category, ...item.words.flatMap(word => [word.en, word.tr])].join(' ');
        if (searchable.toLocaleLowerCase('tr').includes(queryText)) group.lists.push(item);
      }
      const orderedGroups = [...groups.values()].filter(group => group.lists.length).sort((a, b) => {
        const rankA = personalOrder.get(a.key) ?? Number.MAX_SAFE_INTEGER;
        const rankB = personalOrder.get(b.key) ?? Number.MAX_SAFE_INTEGER;
        return rankA - rankB || b.newest - a.newest || compareVocaNames(a.category, b.category);
      });
      results.innerHTML = orderedGroups.length ? orderedGroups.map(group => `<section class="item voca-group">
        <h3 class="voca-category-name" style="margin:0 0 10px">${esc(group.category)}</h3>
        ${group.lists.sort((a, b) => compareVocaNames(a.title, b.title)).map(item => `<div class="item">
          <strong>${esc(item.title)}</strong>
          <div class="muted">${vocaWordCount(item.words.length)} · ${esc(item.authorName || vocaT('Topluluk üyesi'))}</div>
          <div class="row" style="margin-top:10px">
            <button class="btn alt small" data-preview="${esc(item.id)}">${vocaT('Önizle')}</button>
            <button class="btn alt small" data-study="${esc(item.id)}">${vocaT('Çalış')}</button>
            <button class="btn small" data-copy="${esc(item.id)}">${vocaT('Listelerime ekle')}</button>
          </div>
        </div>`).join('')}
      </section>`).join('') : `<div class="empty">${vocaT('Eşleşen paylaşım bulunamadı.')}</div>`;
      results.querySelectorAll('[data-preview]').forEach(b=>b.onclick=()=>{const x=items.find(v=>v.id===b.dataset.preview);if(x)window.vocaOpenPublicDetail(x)});results.querySelectorAll('[data-study]').forEach(b=>b.onclick=()=>{const x=items.find(v=>v.id===b.dataset.study);if(x)window.vocaStartPublicStudy(x)});results.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>{const x=items.find(v=>v.id===b.dataset.copy);if(!x)return;if(!current||!window.vocaReady){say(vocaT("Listeyi kendine eklemek için giriş yapıp verilerinin yüklenmesini beklemelisin."));account.scrollIntoView({behavior:'smooth'});return}const db=window.wordmasterCommunityDb();const c={id:crypto.randomUUID(),name:x.category||'Topluluk'};const l={id:crypto.randomUUID(),categoryId:c.id,name:x.title};db.categories.unshift(c);db.lists.push(l);let added=0;for(const w of x.words){let existing=db.words.find(v=>v.en.trim().toLocaleLowerCase('en')===w.en.trim().toLocaleLowerCase('en')&&v.tr===w.tr&&v.example===w.example);if(existing){if(!existing.listIds.includes(l.id))existing.listIds.push(l.id)}else{db.words.push({id:crypto.randomUUID(),en:w.en,tr:w.tr,example:w.example||'',listIds:[l.id],srs:{reps:0,interval:0,ease:2.5,due:new Date().toLocaleDateString('en-CA'),misses:0}});added++}}window.wordmasterCommunitySave();window.wordmasterCommunityRefreshOwn?.();say(vocaT("Liste kopyalandı: ")+x.title+' · '+added+vocaT(" yeni kelime. Kopyan bağımsızdır."));})};
    const moreBtn=document.createElement('button');moreBtn.className='btn alt';moreBtn.textContent=vocaT("Daha fazla liste yükle");moreBtn.style.cssText='display:block;margin:16px auto 22px';results.insertAdjacentElement('afterend',moreBtn);
    async function load(next=false){if(publicLoading)return;publicLoading=true;moreBtn.disabled=true;say(next?vocaT("Yeni listeler yükleniyor..."):vocaT("Listeler yükleniyor..."));try{const snap=await getDocs(next&&lastPublicDoc?query(publicCollection,startAfter(lastPublicDoc),limit(100)):query(publicCollection,limit(100)));if(!next)items=[];if(snap.docs.length)lastPublicDoc=snap.docs[snap.docs.length-1];morePublic=snap.docs.length===100;const existing=new Set(items.map(x=>x.id));for(const d of snap.docs){const item={id:d.id,...d.data()};if(Array.isArray(item.words)&&!existing.has(item.id)){items.push(item);existing.add(item.id)}}render();window.vocaRefreshSharing?.();say(items.length+vocaT(" topluluk listesi yüklendi")+(morePublic?vocaT(" · Daha fazla liste olabilir."):'.'));moreBtn.style.display=morePublic?'block':'none'}catch(e){say(vocaT("Listeler yüklenemedi: ")+(e.code||e.message));moreBtn.style.display='block'}finally{publicLoading=false;moreBtn.disabled=false}}
    moreBtn.onclick=()=>load(true);
    document.getElementById('communitySearch').addEventListener('input',render);
    document.getElementById('communityRefresh').onclick=load;
    document.getElementById('communityPublish').onclick=async()=>{if(!current||!window.vocaReady)return say(vocaT("Liste yayımlamak için giriş yapıp verilerinin yüklenmesini bekle."));const db=window.wordmasterCommunityDb(),id=document.getElementById('communityOwnList').value,l=db.lists.find(x=>x.id===id);if(!l)return say(vocaT("Önce yayımlanacak listeyi seç."));const words=db.words.filter(w=>w.listIds.includes(id)).map(w=>({en:w.en,tr:w.tr,example:w.example||''}));if(!words.length)return say(vocaT("Boş liste yayımlanamaz."));if(words.length>500)return say(vocaT("Bir paylaşım en fazla 500 kelime içerebilir."));if(!confirm(vocaT("“{0}” listesindeki {1} kelime herkese açık yayımlansın mı?", l.name, words.length)))return;try{await addDoc(publicCollection,{ownerUid:current.uid,authorName:current.email.split('@')[0],title:l.name,category:db.categories.find(c=>c.id===l.categoryId)?.name||'Genel',words,createdAt:serverTimestamp()});say(vocaT("Liste yayımlandı."));await load()}catch(e){say(vocaT("Yayımlanamadı: ")+e.code)}};
    const ownedPublications=()=>items.filter(x=>current&&x.ownerUid===current.uid);
    let bulkSharingBusy=false;
    async function bulkSharing(action){
      if(bulkSharingBusy||!current||!window.vocaReady)return;
      const db=window.wordmasterCommunityDb();
      const owned=ownedPublications();
      const candidates=action==='share'?db.lists.filter(l=>!owned.some(p=>p.localListId===l.id)):owned;
      if(!candidates.length){say(vocaT("Değiştirilecek liste bulunamadı."));return}
      const message=action==='share'?candidates.length+vocaT(" liste paylaşılacak. Boş veya 500 kelimeyi aşan listeler atlanacak. Devam edilsin mi?"):candidates.length+vocaT(" paylaşım topluluktan kaldırılacak. Kişisel listelerin korunacak. Devam edilsin mi?");
      if(!confirm(message))return;
      bulkSharingBusy=true;
      let ok=0,skipped=0,errors=0;
      const buttons=document.querySelectorAll('[data-bulk-sharing]');
      buttons.forEach(b=>b.disabled=true);
      try{
        for(const entry of candidates){
          if(!current||!window.vocaReady)break;
          try{
            if(action==='share'){
              const words=db.words.filter(w=>w.listIds.includes(entry.id)).map(w=>({en:w.en,tr:w.tr,example:w.example||''}));
              if(!words.length||words.length>500){skipped++;continue}
              const c=db.categories.find(v=>v.id===entry.categoryId);
              await addDoc(publicCollection,{ownerUid:current.uid,localListId:entry.id,authorName:current.email.split('@')[0],title:entry.name,category:c?.name||'Genel',words,createdAt:serverTimestamp()});
            }else{
              await deleteDoc(doc(store,'publicLists',entry.id));
            }
            ok++;
          }catch(e){errors++;say(vocaT("İşlem devam ediyor: ")+ok+vocaT(" başarılı, ")+errors+vocaT(" hatalı. Son hata: ")+(e.code||e.message))}
          const progress=document.getElementById('sharingBulkStatus');
          if(progress)progress.textContent=(ok+skipped+errors)+' / '+candidates.length+vocaT(" işlendi");
        }
        await load();
        say((action==='share'?vocaT("Paylaşım"):vocaT("Paylaşımı kaldırma"))+vocaT(" tamamlandı: ")+ok+vocaT(" başarılı, ")+skipped+vocaT(" atlandı, ")+errors+vocaT(" hata."));
      }finally{
        bulkSharingBusy=false;
        buttons.forEach(b=>b.disabled=false);
      }
    }
    document.getElementById('shareAllLists')?.addEventListener('click',()=>bulkSharing('share'));
    document.getElementById('unshareAllLists')?.addEventListener('click',()=>bulkSharing('unshare'));
    window.vocaRefreshSharing=()=>{
      const db=window.wordmasterCommunityDb(),box=document.getElementById('sharingListControls');
      if(!box)return;
      box.replaceChildren();
      if(!current||!window.vocaReady){box.textContent=vocaT("Tek tek paylaşım kutularını görmek için giriş yapıp listelerinin yüklenmesini bekle.");return}
      if(!db.lists.length){box.textContent=vocaT("Henüz kişisel listen yok.");return}
      const categoryIds = new Set(db.categories.map(category => category.id));
      const orderedLists = db.categories.flatMap(category => orderedVocaLists(category.id));
      orderedLists.push(...db.lists.filter(list => !categoryIds.has(list.categoryId)));
      for(const l of orderedLists){
        const c=db.categories.find(v=>v.id===l.categoryId);
        const match=ownedPublications().find(x=>x.localListId===l.id);
        const row=document.createElement('label');row.className='item row between';row.style.display='flex';row.style.alignItems='center';row.style.margin='10px 0';
        const label=document.createElement('span');label.textContent=(c?.name||vocaT("Genel"))+' / '+l.name;
        const check=document.createElement('input');check.type='checkbox';check.checked=!!match;check.style.width='24px';check.style.height='24px';check.style.flexShrink='0';
        check.onchange=async()=>{
          check.disabled=true;
          try{
            if(check.checked){
              const words=db.words.filter(w=>w.listIds.includes(l.id)).map(w=>({en:w.en,tr:w.tr,example:w.example||''}));
              if(!words.length||words.length>500)throw Error(words.length?vocaT("Bir liste en fazla 500 kelime içerebilir."):vocaT("Boş liste paylaşılamaz."));
              if(!confirm(vocaT("“{0}” listesini toplulukla paylaşmak istiyor musun?", l.name))){check.checked=false;return}
              await addDoc(publicCollection,{ownerUid:current.uid,localListId:l.id,authorName:current.email.split('@')[0],title:l.name,category:c?.name||'Genel',words,createdAt:serverTimestamp()});
              say(vocaT("Liste toplulukta yayımlandı."));
            }else{
              if(!match){check.checked=false;return}
              if(!confirm(vocaT("“{0}” listesini topluluktan kaldırmak istiyor musun? Kişisel listen korunacak.", l.name))){check.checked=true;return}
              await deleteDoc(doc(store,'publicLists',match.id));
              say(vocaT("Liste topluluktan kaldırıldı."));
            }
            await load();
          }catch(e){check.checked=!check.checked;say(vocaT("Paylaşım değiştirilemedi: ")+(e.code||e.message))}
          finally{check.disabled=false}
        };
        row.append(label,check);box.append(row);
      }
      const legacy=ownedPublications().filter(x=>!x.localListId||!db.lists.some(l=>l.id===x.localListId));
      if(legacy.length){
        const title=document.createElement('p');title.className='muted';title.textContent=vocaT("Önceden yayımlanan listeler (kaldırılabilir):");box.append(title);
        for(const x of legacy){
          const row=document.createElement('div');row.className='item row between';row.style.margin='8px 0';
          const name=document.createElement('span');name.textContent=x.title+' · '+vocaWordCount(x.words.length);
          const button=document.createElement('button');button.className='btn danger small';button.textContent=vocaT("Yayından kaldır");
          button.onclick=async()=>{if(!confirm(vocaT("“{0}” topluluktan kaldırılsın mı?", x.title)))return;button.disabled=true;try{await deleteDoc(doc(store,'publicLists',x.id));await load()}catch(e){say(vocaT("Kaldırılamadı: ")+(e.code||e.message));button.disabled=false}};
          row.append(name,button);box.append(row);
        }
      }
    };
    window.wordmasterCommunityRefreshOwn=()=>{const db=window.wordmasterCommunityDb();document.getElementById('communityOwnList').innerHTML=db.lists.map(l=>'<option value="'+esc(l.id)+'">'+esc(db.categories.find(c=>c.id===l.categoryId)?.name||'')+' / '+esc(l.name)+'</option>').join('');render()};
    window.wordmasterCommunityRefreshOwn();load();
  }catch(e){say(vocaT("Topluluk hizmeti başlatılamadı: ")+e.message)}
}