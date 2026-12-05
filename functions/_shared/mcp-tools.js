const definitions=[
 {name:'text_statistics',description:'Count words, lines and Unicode characters in supplied text.',inputSchema:{type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:'deduplicate_lines',description:'Remove exact duplicate lines while preserving their original order.',inputSchema:{type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:'format_json',description:'Parse and format supplied JSON. Does not execute code.',inputSchema:{type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false},annotations:{readOnlyHint:true}}
];
export function listTools(){return definitions;}
export function callTool(name,args){
 const def=definitions.find(x=>x.name===name);
 if(!def)throw Error('Unknown tool.');
 if(!args||typeof args.text!=='string'||Object.keys(args).some(k=>k!=='text')||args.text.length>100000)throw Error('Supply a text string within the request safety limit.');
 const t=args.text;let result;
 if(name==='text_statistics')result=JSON.stringify({characters:[...t].length,words:t.trim()?t.trim().split(/\s+/u).length:0,lines:t?t.split(/\r?\n/).length:0},null,2);
 if(name==='deduplicate_lines')result=[...new Set(t.split(/\r?\n/))].join('\n');
 if(name==='format_json'){try{result=JSON.stringify(JSON.parse(t),null,2);}catch{return {isError:true,content:[{type:'text',text:'Invalid JSON.'}]};}}
 return {content:[{type:'text',text:result}],isError:false};
}
