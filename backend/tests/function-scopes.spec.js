const { isCoordinatorFunctionSpaceType, isSpaceType } = require("../dist/utils/structure");

test.each(["PREDIO", "GERAL", "ANDAR", "PORTARIA"])("%s é válido no catálogo de funções", type => {
  expect(isCoordinatorFunctionSpaceType(type)).toBe(true);
  expect(isSpaceType(type)).toBe(type === "PORTARIA");
});
