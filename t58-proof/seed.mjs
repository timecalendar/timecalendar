const rows=[
 ["Jury de projet","Khôlle de maths","Algèbre linéaire","Devoir surveillé de physique"],
 ["Concours blanc","Concours d'éloquence","Devoir maison","Contrôle de gestion"],
 ["TP de chimie","Correction du DS 2","Partiel d'histoire","Temps partiel étudiant"],
]
const ev=[];const now=new Date();
rows.forEach((day,d)=>day.forEach((title,i)=>{const s=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1+d,8+i*2));const e=new Date(+s+90*60000);
ev.push({uid:`t58-${d}-${i}`,title,color:"#1E88E5",groupColor:"#1E88E5",startsAt:s,endsAt:e,location:`Salle ${d+1}0${i+1}`,allDay:false,description:null,teachers:[],tags:[],type:"cm",fields:null,exportedAt:now})}))
const j=JSON.stringify(ev).replaceAll("'","''")
console.log(`insert into calendar(id,name,url,token,"lastUpdatedAt","syncPlannedAt") values ('e2e0e2e0-0000-4000-8000-0000000000a1','Exams T58','https://example.com/t58.ics','t58-exams',now(),now()+interval '30 days') on conflict do nothing; delete from calendar_content where "calendarId"='e2e0e2e0-0000-4000-8000-0000000000a1'; insert into calendar_content(events,"calendarId") values ('${j}','e2e0e2e0-0000-4000-8000-0000000000a1');`)
