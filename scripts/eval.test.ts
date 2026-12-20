import { expect,test } from 'vitest';
import { validateExpected,score,hasIncompleteCoverage } from './eval.ts';
import type {Finding} from '../shared/src/types.ts';
const hit=(ruleId:string,scanner='semgrep',severity:Finding['severity']='medium'):Finding=>({id:'1',scanId:'1',ruleId,scanner,severity,title:'fixture',confidence:1});
test('rejects path traversal, malformed and duplicate expected labels',()=>{
 expect(()=>validateExpected({'../outside':{expected:[]},'clean-app':{expected:[]}})).toThrow();
 expect(()=>validateExpected({'clean-app':{expected:['x','x']}})).toThrow();
 expect(()=>validateExpected({'clean-app':{expected:'x'}})).toThrow();
});
test('scores unique rule per fixture, counts absent labels and false positives, ignores coverage info',()=>{
 const result=score({'clean-app':{expected:[]},demo:{expected:['ai.one','ai.missing']}},{'clean-app':[hit('ai.false')],demo:[hit('ai.one'),hit('ai.one'),hit('coverage','semgrep','info')]});
 expect(result.rows.find(r=>r.scanner==='semgrep')).toMatchObject({tp:1,fp:1,fn:1});
 expect(result.cleanViolations).toBe(1);
});

test('rejects incomplete static analysis coverage even when rule recall is high',()=>{
 expect(hasIncompleteCoverage([hit('semgrep.parse-incomplete','semgrep','info')])).toBe(true);
 expect(hasIncompleteCoverage([hit('ai.one')])).toBe(false);
});
test('scores access-control findings as their own scanner',()=>{
 const result=score({'clean-app':{expected:[]},demo:{expected:['authz.object-ownership']}},{demo:[hit('authz.object-ownership','llm-authz')]});
 expect(result.rows.find(r=>r.scanner==='llm-authz')).toMatchObject({tp:1,fp:0,fn:0});
});
