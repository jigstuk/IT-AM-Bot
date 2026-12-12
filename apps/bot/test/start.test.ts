import test from 'node:test';
import assert from 'node:assert/strict';
import { createBot } from '../src/start';

for (const scenario of ['app','pending','group'] as const) {
  test('/start: '+scenario, async () => {
    const url = 'https://example.test/itam';
    const bot = createBot('12345:test',scenario === 'pending' ? undefined : url);
    bot.botInfo = {id:12345,is_bot:true,first_name:'IT AM',username:'itam_test_bot',
      can_join_groups:true,can_read_all_group_messages:false,supports_inline_queries:false} as typeof bot.botInfo;
    const replies: {text:string;reply_markup?:unknown}[] = [];
    bot.api.config.use(async (_prev,method,payload) => {
      assert.equal(method,'sendMessage');
      replies.push(payload as {text:string});
      return {ok:true,result:true} as never;
    });
    const chat = scenario === 'group' ? {id:-55,type:'group' as const,title:'IT'} : {id:42,type:'private' as const,first_name:'Анна'};
    await bot.handleUpdate({update_id:1,message:{message_id:1,date:1,chat,text:'/start',
      from:{id:42,is_bot:false,first_name:'Анна'},entities:[{type:'bot_command',offset:0,length:6}]}});
    assert.equal(replies.length,1);
    if (scenario === 'app') {
      assert.deepEqual(JSON.parse(JSON.stringify(replies[0].reply_markup)), {inline_keyboard:[[{text:'Открыть IT AM.Bot',web_app:{url}}]]});
    } else {
      assert.equal(replies[0].reply_markup,undefined);
      assert.match(replies[0].text,scenario === 'group' ? /личный чат/ : /после подключения/);
    }
  });
}
