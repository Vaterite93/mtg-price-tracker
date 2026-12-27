// The lists that go in and out of a collection, and what it is worth. Nothing here touches the page.
// A row is {c, n}: a printing from index.html and how many of it the person owns.

// Splits a table into cells. Danish spreadsheets save with ; between the cells, others with , or tabs.
export function readTable(text){
  text=text.replace(/^\ufeff/,'').replace(/^sep=.\r?\n/i,'');
  const first=text.split(/\r?\n/,1)[0],by=[',',';','\t'].map(s=>[first.split(s).length,s]).sort((a,b)=>b[0]-a[0])[0][1];
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quoted){if(ch!=='"')cell+=ch;else if(text[i+1]==='"'){cell+='"';i++}else quoted=false}
    else if(ch==='"'&&!cell)quoted=true;
    else if(ch===by){row.push(cell);cell=''}
    else if(ch==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell=''}
    else cell+=ch;
  }
  if(cell||row.length){row.push(cell.replace(/\r$/,''));rows.push(row)}
  return rows;
}

// The columns that Moxfield, ManaBox, Archidekt, Deckbox and this site use.
const COLUMNS={
  qty:/^(quantity|qty|count|amount)$/,name:/^(name|card ?name|card)$/,code:/^(set ?code|edition ?code|set|edition)$/,
  num:/^(collector ?number|card ?number|number|cn)$/,fin:/^(foil|finish|printing)$/,sf:/^scryfall ?id$/,
};
// The cards in a CSV file as {qty, name, set, num, fin, sf}, or null when the text is not one.
export function readCsv(text){
  const[head,...rows]=readTable(text);
  if(!head||head.length<2)return null;
  const titles=head.map(t=>t.trim().toLowerCase().replace(/_/g,' ')),at={};
  for(const[k,re]of Object.entries(COLUMNS))at[k]=titles.findIndex(t=>re.test(t));
  if(at.name<0||at.qty<0&&at.code<0&&at.sf<0)return null;
  // "Set" can be next to "Set code", where only the second is a code.
  const code=titles.findIndex(t=>/^(set|edition) ?code$/.test(t));if(code>=0)at.code=code;
  const cards=[];
  for(const row of rows){
    const get=k=>(row[at[k]]??'').trim(),name=get('name');
    if(!name)continue;
    const fin=get('fin').toLowerCase(),qty=at.qty<0?1:parseInt(get('qty'),10);
    if(!(qty>0))continue;
    cards.push({qty,name,set:get('code').toUpperCase(),num:get('num').toLowerCase(),
      fin:/etched/.test(fin)?'e':/^(foil|yes|true|1)$|^(?!non).*foil/.test(fin)?'f':'n',sf:get('sf').toLowerCase()});
  }
  return cards;
}

// A cell that starts like a formula would run in a spreadsheet, so it gets a ' in front.
const cell=v=>{let s=String(v??'');if(/^[=+\-@\t]/.test(s)&&typeof v!=='number')s="'"+s;return/[",\r\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s};
export const writeCsv=(rows,currency)=>[
  ['Quantity','Name','Set code','Set name','Collector number','Finish','Scryfall ID','Lowest price','Currency'],
  ...rows.map(({c,n})=>[n,c.name,c.set,c.setName,c.num,{n:'nonfoil',f:'foil',e:'etched'}[c.fin],c.sf,c.lo<Infinity?Math.round(c.lo*100)/100:'',currency]),
].map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';

// shops: the total at each shop, and how many copies it has no price for. changeOf: gives the change of a card in
// percent, or nothing. change: the same for all the cards that have one, which is compared copies.
export function worth(rows,changeOf){
  const t={copies:0,best:0,unpriced:0,shops:(rows[0]?.c.v??[]).map(()=>({total:0,missing:0})),change:null,compared:0};
  let now=0,then=0;
  for(const{c,n}of rows){
    t.copies+=n;
    if(c.lo<Infinity)t.best+=c.lo*n;else t.unpriced+=n;
    c.v.forEach((v,i)=>{if(v==null)t.shops[i].missing+=n;else t.shops[i].total+=v*n});
    const by=changeOf(c);
    if(by!=null&&c.lo<Infinity){now+=c.lo*n;then+=c.lo*n/(1+by/100);t.compared+=n}
  }
  if(then>0)t.change=(now/then-1)*100;
  return t;
}
