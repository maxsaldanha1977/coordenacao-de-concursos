const { editResources } = require("../dist/utils/edit-resources");

const keys = (path, params, body, method = "PUT") => editResources({
  method, route: { path: "/api/v1/" + path }, params: { id: "e", ...params }, body, user: { sub: "p" },
});

test("quantitativos e cadastro disputam a mesma sala, sem bloquear todo o andar", () => {
  const rooms = keys("events/:id/floors/:floorId/student-counts", { floorId: "f" },
    { rooms: [{ spaceId: "a" }, { spaceId: "b" }] });
  expect(rooms).toEqual(["events/e/spaces/a", "events/e/spaces/b"]);
  expect(keys("events/:id/floors/:floorId/spaces/:spaceId", { floorId: "f", spaceId: "a" }))
    .toEqual([rooms[0]]);
});

test("agrupa ações equivalentes e mantém separados eventos e pessoas", () => {
  const member = keys("events/:id/participants/:userId", { userId: "p" });
  expect(keys("events/:id/presence", {}, { userId: "p" }, "POST")).toEqual(member);
  expect(keys("events/:id/participants/:userId/payment", { userId: "p" })).toEqual(member);
  expect(keys("events/:id/participants/:userId", { userId: "q" })).not.toEqual(member);
  expect(keys("events/:id/participants/:userId", { id: "e2", userId: "p" })).not.toEqual(member);
  expect(keys("participants/:participantId", { participantId: "p" })).toEqual(keys("users/me", {}));
  expect(keys("events/:id/checklist/:itemId/toggle", { itemId: "i" }, {}, "POST"))
    .toEqual(keys("events/:id/checklist/:itemId", { itemId: "i" }));
  expect(keys("events/:id/open", {}, {}, "POST")).toEqual(keys("events/:id/close", {}, {}, "POST"));
});
