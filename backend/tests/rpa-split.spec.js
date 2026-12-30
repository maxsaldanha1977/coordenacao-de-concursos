const {parseRpaSplit} = require("../dist/utils/rpa-split");
const {paymentSnapshot} = require("../dist/utils/payment");

test.each([{rpaFirstAmount: 60.75}, {rpaFirstPercent: 33.33}])("preserva a divisão e mantém o adicional separado %j", input => {
  const job = {name:"Fiscal",payAmount:150,...parseRpaSplit(input,150)};
  const member = {event:{assistants:[]}, assignments:[{function:job,space:{hasAdditionalTime:true},additionalPayAmount:30}]};
  const snapshot = paymentSnapshot(member,"coord");
  const key = Object.keys(input)[0];
  job[key] = null;
  expect(snapshot[key]).toBe(String(input[key]));
  expect(snapshot.total).toBe("180");
});
test.each([{rpaFirstPercent:100},{rpaFirstAmount:150},{rpaFirstAmount:-10},{rpaFirstPercent:0},
  {rpaFirstPercent:50,rpaFirstAmount:30},{rpaFirstPercent:0.001}])("rejeita divisão inválida %j", input => {
  expect(()=>parseRpaSplit(input,150)).toThrow();
});
test("valida mudanças da base e permite remover a divisão",()=>{
  const split = parseRpaSplit({rpaFirstAmount:90},120);
  expect(()=>parseRpaSplit({},80,split)).toThrow();
  expect(parseRpaSplit({rpaFirstAmount:null},80,split)).toEqual({rpaFirstAmount:null,rpaFirstPercent:null});
});
