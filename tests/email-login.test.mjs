import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
import { testConfig, limited } from "../netlify/login-source.mjs";
import { loginParticipant } from "../netlify/participant-login.mjs";

const dob = "2001-04-03";
const secret = "x".repeat(40);
const env = testConfig({ VITE_SUPABASE_ANON_KEY: "mock", TRACES_TEST_SCRIPT_SECRET: secret,
  TRACES_TEST_SCRIPT_URL: "https://script.google.com/macros/s/test/exec", TRACES_IMPORT_TOKEN: "mock" });
function sheet() {
  const values = [["Name","Email Address","Gmail ID","DOB","Gender","Participant ID"],
    ["A","a@example.org","a@gmail.com","03/04/2001","Female",""],
    ["B","b@student.example.edu","b@gmail.com",dob,"Male","TB00020"]];
  const props = new Map([["TRACES_TEST_SCRIPT_SECRET",secret],["TRACES_RESPONSE_BOOK","mock"],["TRACES27_COUNTER_TG","17"]]);
  let sent = 0, locked = false;
  const book = {getSheets:()=>[tab], getSpreadsheetTimeZone:()=>"Asia/Kolkata",getId:()=>"mock"};
  const tab = {getParent:()=>book, getSheetId:()=>1, getName:()=>"Form responses 1",
    getLastColumn:()=>6, getLastRow:()=>values.length,
    getRange:(r,c,n=1,w=1)=>({
      getValues:()=>values.slice(r-1,r-1+n).map(row=>row.slice(c-1,c-1+w)),
      getValue:()=>values[r-1][c-1],
      setValue:v=>{assert.ok(locked);values[r-1][c-1]=v;}
    })};
  const context = vm.createContext({
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},
    SpreadsheetApp:{openById:()=>book,flush(){}},MailApp:{sendEmail(){sent++;}},
    LockService:{getScriptLock:()=>({waitLock(){if(context.race){context.race=false;context.submit();}assert.ok(!locked);locked=true;},releaseLock(){locked=false;}})},
    ContentService:{MimeType:{JSON:"json"},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})}
  });
  vm.runInContext(fs.readFileSync(new URL("../google/Code.gs",import.meta.url),"utf8"),context);
  context.submit=()=>context.onFormSubmit_({range:{getRow:()=>2,getSheet:()=>tab}});
  return {context,values,sent:()=>sent,post:input=>context.doPost({postData:{contents:JSON.stringify(input)}})};
}
test("form trigger races login and repeated calls issue one ID and one email",()=>{
  for(const race of [true,false]){
    const s=sheet(); s.context.race=race;
    const request={secret,identifier:" A@GMAIL.COM ",dob};
    assert.equal(s.post({...request,secret:"bad"}).status,"unavailable");
    assert.equal(s.post({...request,dob:"2000-01-01"}).status,"invalid");
    assert.equal(s.values[1][5],"");
    assert.equal(s.post(request).row.at(-1),"TG00018");
    s.context.submit();
    assert.equal(s.post(request).row.at(-1),"TG00018");
    assert.equal(s.sent(),1);
  }
});
test("verified sheet row imports only once then login uses the same ID",async t=>{
  const s=sheet();
  let imported=false;
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    const data=JSON.parse(opts.body);
    if(url===env.TRACES_TEST_SCRIPT_URL)return Response.json(s.post(data));
    if(data.action==="import_registrations"){
      assert.equal(imported,false);imported=true;
      assert.equal(data.rows[0].participant_id,"TG00018");
      assert.equal(data.rows[0].email,"a@example.org");
      return Response.json({ok:true,inserted:1});
    }
    if(!imported)return Response.json({ok:false},{status:401});
    return Response.json({ok:true,token:"mock",participant:{participant_id:data.participantId}});
  });
  const login=(participantId,date=dob)=>loginParticipant({participantId,dob:date},env,"ip");
  for(const id of [" A@GMAIL.COM ","a@example.org","tg00018","B@STUDENT.EXAMPLE.EDU"]){
    const result=await login(id);
    assert.equal(result.status,200);
    assert.ok(!JSON.stringify(result.body).includes(dob));
  }
  s.values[2][1]="a@example.org";
  assert.equal((await login("a@example.org")).status,409);
  assert.deepEqual(await login("a@example.org","2000-01-01"),await login("unknown@example.org"));
});
test("server throttle expires and isolates IPs",()=>{
  for(let i=0;i<15;i++)assert.equal(limited("one",0),false);
  assert.equal(limited("one",1),true);
  assert.equal(limited("two",1),false);
  assert.equal(limited("one",60000),false);
});

test("sheet outage fails closed and recovery authenticates without importing", async t => {
  const s=sheet();
  let down=true;
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    const data=JSON.parse(opts.body);
    if(url===env.TRACES_TEST_SCRIPT_URL){
      if(down)throw Error("private failure");
      return Response.json(s.post(data));
    }
    assert.equal(data.action,"participant_login");
    return Response.json({ok:true,token:"mock",participant:{participant_id:data.participantId}});
  });
  const login=()=>loginParticipant({participantId:"b@student.example.edu",dob},env,"recovery");
  assert.deepEqual(await login(),{status:503,body:{error:"Unable to log in at the moment. Please try again shortly."}});
  down=false;
  assert.equal((await login()).body.participant.participantId,"TB00020");
});
