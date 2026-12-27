const { parseAssignmentAdditionalPay } = require("../dist/utils/structure");

const room = {type: "SALA", hasAdditionalTime: true};
test("a sala determina o adicional sem depender do botão", () => {
  expect(parseAssignmentAdditionalPay(room, {additionalPayAmount:30.5}))
    .toEqual({additionalTime:true,additionalPayAmount:30.5});
  expect(parseAssignmentAdditionalPay(room, {additionalTime:false,additionalPayAmount:0}))
    .toEqual({additionalTime:true,additionalPayAmount:0});
  expect(() => parseAssignmentAdditionalPay(room, {})).toThrow("valor");
  expect(() => parseAssignmentAdditionalPay(room, {additionalPayAmount:-1})).toThrow();
});
test("salas comuns e outros ambientes não recebem o adicional", () => {
  for (const space of [{...room,hasAdditionalTime:false},{...room,type:"CORREDOR"}]) {
    expect(parseAssignmentAdditionalPay(space, {})).toEqual({additionalTime:false,additionalPayAmount:null});
    expect(() => parseAssignmentAdditionalPay(space, {additionalPayAmount:20})).toThrow();
  }
});
