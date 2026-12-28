// 문제 엑셀(.xlsx) 만들기와 읽기. 문제 등록 화면에서 필요할 때만 불러온다.
const load=(src,name)=>window[name]?Promise.resolve(window[name]):new Promise((ok,no)=>{const s=document.createElement("script");s.src=src;s.onload=()=>ok(window[name]);s.onerror=()=>{s.remove();no(new Error("엑셀 기능을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요."))};document.head.append(s)});
const excel=()=>load("https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js","ExcelJS");
const zip=()=>load("https://cdn.jsdelivr.net/npm/fflate@0.8.2/umd/index.js","fflate");

const COLS=[["번호",7],["답변 방식",13],["형식",11],["문제",42],["문제 이미지",24],["보기 1",22],["보기 2",22],["보기 3",22],["보기 4",22],["보기 5",22],["정답",20],["시간(초)",10],["점수",8]];
const TYPE={mc:"객관식",sa:"주관식",ox:"OX"},MODE={buzz:"버저",all:"동시 답변",rep:"팀 대표"};
const C={head:"FF07443F",sub:"FFE3F3F0",line:"FFB9D5D1",ans:"FFFFF4B8",gray:"FFE4E4E4"};
const fill=c=>({type:"pattern",pattern:"solid",fgColor:{argb:c}});

/* ───── 만들기 ───── */
const sizeOf=src=>new Promise(ok=>{const i=new Image();i.onload=()=>ok([i.naturalWidth,i.naturalHeight]);i.onerror=()=>ok([4,3]);i.src=src});
async function table(wb,ws,at,qs,blank){
  COLS.forEach(([,w],i)=>ws.getColumn(i+1).width=w);
  const h=ws.getRow(at);h.height=26;
  COLS.forEach(([t],i)=>{const c=h.getCell(i+1);c.value=t;c.font={bold:true,color:{argb:"FFFFFFFF"},size:12};c.fill=fill(C.head);c.alignment={vertical:"middle",horizontal:"center"}});
  const put=(src,row,col,hasText)=>sizeOf(src).then(([w,hh])=>{
    const bw=COLS[col][1]*7-10,bh=hasText?78:104,k=Math.min(bw/w,bh/hh);
    ws.addImage(wb.addImage({base64:src,extension:/^data:image\/png/.test(src)?"png":"jpeg"}),{tl:{nativeCol:col,nativeColOff:60000,nativeRow:row-1,nativeRowOff:(hasText?34:8)*9525},ext:{width:Math.round(w*k),height:Math.round(hh*k)},editAs:"oneCell"});
  });
  const last=qs.length+blank;
  for(let i=0;i<last;i++){
    const q=qs[i],n=at+1+i,r=ws.getRow(n);
    r.height=q&&(q.img||q.oimg?.some(Boolean))?90:q?34:26;
    const v=q?[i+1,MODE[q.m],TYPE[q.t],q.q,"",...[0,1,2,3,4].map(j=>q.o?.[j]||""),q.t==="mc"?q.a+1+"번":q.a,q.sec,q.pt]:[i+1];
    COLS.forEach((_,j)=>{const c=r.getCell(j+1),x=v[j];if(x!==""&&x!=null)c.value=x;
      c.border={top:{style:"thin",color:{argb:C.line}},left:{style:"thin",color:{argb:C.line}},bottom:{style:"thin",color:{argb:C.line}},right:{style:"thin",color:{argb:C.line}}};
      const text=j===3||(j>4&&j<11);if(text)c.numFmt="@";
      c.alignment={vertical:j>4&&j<10?"top":"middle",horizontal:text?"left":"center",indent:text?1:0,wrapText:true};
      if(j===0){c.fill=fill(C.sub);c.font={color:{argb:"FF5B7A76"}}}else if(j===10)c.fill=fill(C.ans)});
    r.getCell(2).dataValidation={type:"list",allowBlank:true,formulae:['"버저,동시 답변,팀 대표"'],showErrorMessage:true,errorTitle:"답변 방식",error:"목록에서 '버저', '동시 답변', '팀 대표' 중 하나를 골라 주세요."};
    r.getCell(3).dataValidation={type:"list",allowBlank:true,formulae:['"객관식,주관식,OX"'],showErrorMessage:true,errorTitle:"형식",error:"목록에서 '객관식', '주관식', 'OX' 중 하나를 골라 주세요."};
    if(q?.img)await put(q.img,n,4,false);
    for(let j=0;j<5;j++)if(q?.oimg?.[j])await put(q.oimg[j],n,5+j,!!q.o[j]);
  }
  /* 주관식과 OX는 보기 칸을 회색으로 */
  ws.addConditionalFormatting({ref:`F${at+1}:J${at+last}`,rules:[{type:"expression",priority:1,formulae:[`OR($C${at+1}="주관식",$C${at+1}="OX")`],style:{fill:{type:"pattern",pattern:"solid",bgColor:{argb:C.gray}}}}]});
}
/* qs: 이미지가 data URL로 채워진 문제들, samples: 작성 방법에 보여 줄 예시 */
export async function writeXlsx(qs,samples){
  const X=await excel(),wb=new X.Workbook();
  const ws=wb.addWorksheet("문제",{views:[{state:"frozen",xSplit:4,ySplit:3,showGridLines:false}],pageSetup:{orientation:"landscape",fitToPage:true,fitToWidth:1,fitToHeight:0}});
  ws.mergeCells("A1:M1");ws.getCell("A1").value="퀴즈 문제";ws.getCell("A1").font={bold:true,size:18,color:{argb:C.head}};ws.getRow(1).height=30;
  ws.mergeCells("A2:M2");ws.getCell("A2").value="한 줄에 한 문제씩 적으세요. 이미지는 넣을 칸을 고르고 [삽입 → 그림]으로 넣습니다 (문제 이미지 칸, 보기 칸). 자세한 설명과 예시는 아래 '작성 방법' 시트에 있어요.";
  ws.getCell("A2").alignment={wrapText:true,vertical:"middle"};ws.getRow(2).height=34;
  await table(wb,ws,3,qs,Math.max(20,50-qs.length));

  const g=wb.addWorksheet("작성 방법",{views:[{showGridLines:false}],pageSetup:{orientation:"landscape",fitToPage:true,fitToWidth:1,fitToHeight:0}});
  COLS.forEach(([,w],i)=>g.getColumn(i+1).width=w);
  g.getCell("A1").value="작성 방법";g.getCell("A1").font={bold:true,size:18,color:{argb:C.head}};g.getRow(1).height=30;
  const info=[["답변 방식","필수","버저: 가장 먼저 누른 사람이 답합니다.  동시 답변: 모두 폰으로 답합니다.  팀 대표: 팀마다 먼저 누른 한 명만 답합니다 (팀전)."],["형식","필수","객관식, 주관식, OX 중에서 고릅니다."],["문제","필수","문제 글입니다. 문제 이미지가 있으면 비워도 됩니다."],["문제 이미지","선택","넣지 않아도 됩니다. 칸을 고르고 [삽입 → 그림]으로 넣으세요."],["보기 1~5","객관식만","2개 이상 적습니다. 글자만, 이미지만, 글자와 이미지 함께 모두 됩니다."],["정답","필수","객관식은 번호(예: 2번), OX는 O 또는 X, 주관식은 정답 글자. 여러 답을 인정하려면 | 로 나눕니다 (예: 서울|서울특별시)."],["시간(초), 점수","선택","비워 두면 버저 15초, 나머지 20초, 1점입니다."]];
  info.forEach((x,i)=>{const n=i+3,r=g.getRow(n);r.height=24;g.mergeCells(`A${n}:B${n}`);g.mergeCells(`D${n}:M${n}`);
    [["A",x[0]],["C",x[1]],["D",x[2]]].forEach(([c,v],k)=>{const y=g.getCell(c+n);y.value=v;y.alignment={vertical:"middle",horizontal:k===1?"center":"left"};y.font={bold:!k};y.border={bottom:{style:"thin",color:{argb:C.line}}};if(!k)y.fill=fill(C.sub)})});
  g.getCell("A11").value="예시 (이 시트의 내용은 앱에 등록되지 않습니다)";g.getCell("A11").font={bold:true,size:14,color:{argb:C.head}};g.getRow(11).height=28;
  await table(wb,g,12,samples,0);
  return wb.xlsx.writeBuffer();
}

/* ───── 읽기 ───── */
const tags=(n,t)=>[...n.getElementsByTagNameNS("*",t)],kid=(n,t)=>[...n.children].find(c=>c.localName===t);
const relId=n=>{for(const a of n.attributes)if(a.localName==="id"&&a.prefix)return a.value};
const colNo=ref=>{let n=0;for(const c of ref.replace(/\d+/g,""))n=n*26+c.charCodeAt(0)-64;return n-1};
const colName=i=>String.fromCharCode(65+i);
const EMU=9525,EDGE=24*EMU; /* 그림을 옆 칸에 살짝 걸쳐 놓아도 맞는 칸으로 본다 */

export async function readXlsx(buf){
  const {unzipSync,strFromU8}=await zip();
  let z;try{z=unzipSync(new Uint8Array(buf))}catch{throw new Error("엑셀 파일을 열 수 없어요. 암호를 풀고 .xlsx 형식으로 저장해 주세요.")}
  const xml=p=>z[p]?new DOMParser().parseFromString(strFromU8(z[p]),"application/xml"):null;
  const rels=p=>{const d=p.slice(0,p.lastIndexOf("/")+1),x=xml(d+"_rels/"+p.slice(d.length)+".rels"),m={};
    if(x)for(const r of tags(x,"Relationship")){let t=r.getAttribute("Target");if(t.startsWith("/"))t=t.slice(1);else{const s=(d+t).split("/"),o=[];for(const y of s)y===".."?o.pop():y!=="."&&o.push(y);t=o.join("/")}m[r.getAttribute("Id")]={t,type:r.getAttribute("Type")||""}}
    return m};
  const wb=xml("xl/workbook.xml");if(!wb)throw new Error("엑셀 파일(.xlsx)이 아니에요.");
  const sheets=tags(wb,"sheet"),pick=sheets.find(s=>s.getAttribute("name").trim()==="문제")||sheets[0],sp=rels("xl/workbook.xml")[relId(pick)].t,ws=xml(sp),srel=rels(sp);
  const str=n=>tags(n,"t").filter(t=>t.parentNode.localName!=="rPh").map(t=>t.textContent).join("");
  const ss=xml("xl/sharedStrings.xml"),shared=ss?tags(ss,"si").map(str):[];

  /* "셀에 배치"한 그림: 셀의 vm → metadata → richData → 이미지 파일 */
  const meta=xml("xl/metadata.xml"),rv=xml("xl/richData/rdrichvalue.xml"),rst=xml("xl/richData/rdrichvaluestructure.xml"),rrp="xl/richData/richValueRel.xml",rr=xml(rrp),rrl=rr?rels(rrp):{};
  const inCell=vm=>{try{
    const rc=tags(tags(tags(meta,"valueMetadata")[0],"bk")[vm-1],"rc")[0],type=tags(meta,"metadataType")[rc.getAttribute("t")-1].getAttribute("name");
    const fm=tags(meta,"futureMetadata").find(f=>f.getAttribute("name")===type),v=tags(rv,"rv")[tags(tags(fm,"bk")[rc.getAttribute("v")],"rvb")[0].getAttribute("i")];
    const k=tags(tags(rst,"s")[v.getAttribute("s")],"k").findIndex(k=>k.getAttribute("n")==="_rvRel:LocalImageIdentifier");
    return rrl[relId(tags(rr,"rel")[tags(v,"v")[k].textContent])].t;
  }catch{return null}};

  const cells={},pics=[],heights={},fmt=tags(ws,"sheetFormatPr")[0],defH=+(fmt?.getAttribute("defaultRowHeight")||15),widths=[],defW=+(fmt?.getAttribute("defaultColWidth")||9.14);
  for(const c of tags(ws,"col"))for(let i=+c.getAttribute("min");i<=Math.min(60,+c.getAttribute("max"));i++)widths[i-1]=c.getAttribute("hidden")==="1"?0:+(c.getAttribute("width")||defW);
  let rn=0;
  for(const r of tags(ws,"row")){rn=+(r.getAttribute("r")||rn+1);if(r.getAttribute("ht"))heights[rn-1]=+r.getAttribute("ht");let cn=-1;const o=cells[rn-1]={};
    for(const c of [...r.children].filter(x=>x.localName==="c")){const ref=c.getAttribute("r");cn=ref?colNo(ref):cn+1;const t=c.getAttribute("t"),v=kid(c,"v")?.textContent??"";
      if(c.getAttribute("vm")){const p=inCell(+c.getAttribute("vm"));if(p)pics.push({row:rn-1,col:cn,path:p})}
      o[cn]=(t==="s"?shared[+v]??"":t==="inlineStr"?str(c):t==="e"?"":t==="b"?(v==="1"?"O":"X"):v).trim()}}

  /* 셀 위에 띄운 그림 */
  const wOf=i=>Math.round((widths[i]??defW)*7+5)*EMU,hOf=i=>(heights[i]??defH)*12700;
  const locate=(i,off,size)=>{while(off>=size(i)&&i<5000){off-=size(i);i++}return i};
  for(const d of tags(ws,"drawing")){const dp=srel[relId(d)]?.t,x=dp&&xml(dp);if(!x)continue;const dr=rels(dp);
    for(const a of [...x.documentElement.children]){
      const from=kid(a,"from"),to=kid(a,"to"),ext=kid(a,"ext"),pos=kid(a,"pos"),num=(n,t)=>+(kid(n,t)?.textContent||0);
      let c=0,co=0,r=0,ro=0,w=2*EDGE,h=2*EDGE;
      if(from){c=num(from,"col");co=num(from,"colOff");r=num(from,"row");ro=num(from,"rowOff")}else if(pos){co=+pos.getAttribute("x");ro=+pos.getAttribute("y")}else continue;
      if(ext){w=+ext.getAttribute("cx");h=+ext.getAttribute("cy")}
      else if(to){if(num(to,"col")===c)w=num(to,"colOff")-co;if(num(to,"row")===r)h=num(to,"rowOff")-ro}
      const col=locate(c,co+Math.min(w/2,EDGE),wOf),row=locate(r,ro+Math.min(h/2,EDGE),hOf);
      for(const b of tags(a,"blip")){let id;for(const t of b.attributes)if(t.localName==="embed")id=t.value;const path=dr[id]?.t;if(!path)continue;
        const s=b.parentNode&&kid(b.parentNode,"srcRect"),e=n=>Math.max(0,+(s?.getAttribute(n)||0))/1e5;
        pics.push({row,col,path,crop:s?[e("l"),e("t"),e("r"),e("b")]:null})}
    }}

  /* 제목 줄을 찾아 열 위치를 정한다. 열 순서를 바꾸거나 열을 지워도 된다 */
  const key=s=>{s=(s||"").replace(/\s|\(.*\)/g,"");const o=/^보기([1-5])$/.exec(s);return o?"o"+(o[1]-1):{답변방식:"m",방식:"m",형식:"t",문제:"q",문제이미지:"qi",정답:"a",시간:"sec",점수:"pt"}[s]};
  const rows=Object.keys(cells).map(Number).sort((a,b)=>a-b);let head=-1,map={};
  for(const r of rows.slice(0,20)){const m={};for(const c in cells[r]){const k=key(cells[r][c]);if(k&&!(k in m))m[k]=+c}if("m" in m&&"t" in m&&"a" in m&&("q" in m||"qi" in m)){head=r;map=m;break}}
  if(head<0)throw new Error("제목 줄(답변 방식, 형식, 문제, 정답…)을 찾지 못했어요. '엑셀 양식 받기'로 받은 파일에 적어 주세요.");
  const byCol={};for(const k in map)byCol[map[k]]=k;
  const out={},notes=[],row=r=>out[r]??={n:r+1,m:"",t:"",q:"",a:"",sec:"",pt:"",o:["","","","",""],img:null,oimg:[]};
  for(const r of rows)if(r>head)for(const c in cells[r]){const k=byCol[c],v=cells[r][c];if(!k||k==="qi"||!v)continue;const x=row(r);if(k[0]==="o")x.o[k[1]]=v;else x[k]=v}
  for(const p of pics){
    if(p.row<=head)continue;const k=byCol[p.col],where=colName(p.col)+(p.row+1);
    if(k!=="q"&&k!=="qi"&&k?.[0]!=="o"){notes.push(`${where} 칸의 그림은 문제나 보기 칸이 아니에요. '문제 이미지'나 '보기' 칸으로 옮겨 주세요.`);continue}
    if(!z[p.path])continue;const x=row(p.row),pic={blob:new Blob([z[p.path]],{type:{png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",gif:"image/gif",webp:"image/webp",bmp:"image/bmp",svg:"image/svg+xml"}[p.path.split(".").pop().toLowerCase()]||""}),crop:p.crop,where};
    if(k[0]==="o"){if(x.oimg[k[1]])notes.push(`${where} 칸에 그림이 두 개 이상 있어요. 하나만 남겨 주세요.`);x.oimg[k[1]]=pic}
    else{if(x.img)notes.push(`${p.row+1}행 문제에 그림이 두 개 이상 있어요. 하나만 남겨 주세요.`);x.img=pic}
  }
  return {rows:Object.values(out).sort((a,b)=>a.n-b.n),notes};
}
