import { test, expect } from "@playwright/test";
import { api, ApiError, login, type LoginData } from "../support/api";
import { readFixtures, type Fixtures } from "../support/provision";

/**
 * School content shared with the whole school or with some classes only, across teacher, School Admin and student:
 * who sees what, what the AI gets for a school-wide character, and that sharing cannot be narrowed (or content hidden)
 * while an assignment still sends a class to it.
 */
type Item = { id: string; name: string; contentScope: string; classIds?: string[] | null; contextIds?: string[] | null };
type Page<T> = { content: T[] };

const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error("expected the request to be refused");
};
const futureDeadline = () => {
  const d = new Date(Date.now() + 7 * 24 * 3600_000);
  return d.toISOString().slice(0, 19);
};

test.describe.serial("B2B — phạm vi nội dung riêng của trường", () => {
  let f: Fixtures;
  let teacher: LoginData;
  let schoolAdmin: LoginData;
  let student: LoginData;
  let otherClassId: string;
  let wide: Item; // SCHOOL_WIDE context
  let mine: Item; // CLASS_ONLY context shared with the student's class
  let other: Item; // CLASS_ONLY context shared with another class only
  let hero: Item; // SCHOOL_WIDE character linked to all three
  let assignmentId: string;
  const stamp = Date.now().toString(36);

  test.beforeAll(async () => {
    f = readFixtures()!;
    [teacher, schoolAdmin, student] = await Promise.all([
      login(f.teacher.email, f.teacher.password),
      login(f.schoolAdmin.email, f.schoolAdmin.password),
      login(f.students[0].email, f.students[0].password),
    ]);
    const academicYear = new Date().getMonth() >= 6 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    const room = await api<{ id: string }>("POST", "/classrooms", {
      token: schoolAdmin.accessToken,
      body: { className: `10KHAC-${stamp}`, gradeLevel: 10, academicYear, teacherId: f.teacher.uid },
    });
    otherClassId = room.id;

    const context = (name: string, contentScope: string, classIds: string[]) =>
      api<Item>("POST", "/teacher/local-contents/contexts", {
        token: teacher.accessToken,
        body: { name: `${name} ${stamp}`, description: `Mô tả riêng của ${name} ${stamp}`, contentScope, classIds, isPublished: true },
      });
    wide = await context("Sự kiện toàn trường", "SCHOOL_WIDE", []);
    mine = await context("Sự kiện lớp mình", "CLASS_ONLY", [f.classId]);
    other = await context("Sự kiện lớp khác", "CLASS_ONLY", [otherClassId]);
    hero = await api<Item>("POST", "/teacher/local-contents/characters", {
      token: teacher.accessToken,
      body: {
        name: `Nhân vật toàn trường ${stamp}`,
        background: "Nhân vật thử phạm vi nội dung",
        contentScope: "SCHOOL_WIDE",
        contextIds: [wide.id, mine.id, other.id],
        isPublished: true,
      },
    });
  });

  test("B2B-SCOPE-01 học sinh chỉ thấy sự kiện toàn trường và của lớp mình", async () => {
    const list = await api<Page<Item>>("GET", "/student/local-contents/contexts?size=100", { token: student.accessToken });
    const ids = list.content.map((c) => c.id);
    expect(ids).toContain(wide.id);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(other.id);
    const denied = await failure(api("GET", `/student/local-contents/contexts/${other.id}`, { token: student.accessToken }));
    expect([403, 404]).toContain(denied.status);
  });

  test("B2B-SCOPE-02 nhân vật toàn trường không lộ tên sự kiện của lớp khác", async () => {
    const character = await api<{ contexts?: { contextId: string; name: string }[] }>("GET", `/characters/${hero.id}`, {
      token: student.accessToken,
    });
    const names = (character.contexts ?? []).map((c) => c.contextId);
    expect(names).toContain(wide.id);
    expect(names).toContain(mine.id);
    expect(names).not.toContain(other.id);
  });

  test("B2B-SCOPE-03 giao bài đọc cho lớp → học sinh thấy bài", async () => {
    const created = await api<{ assignmentId: string }>("POST", "/teacher/assignments", {
      token: teacher.accessToken,
      body: {
        classId: f.classId,
        title: `Đọc sự kiện toàn trường ${stamp}`,
        assignmentType: "CONTEXT_READING",
        targetId: wide.id,
        deadline: futureDeadline(),
        minRequirement: 30,
      },
    });
    assignmentId = created.assignmentId;
    const items = await api<{ assignmentId: string }[]>("GET", "/student/assignments?size=100", { token: student.accessToken });
    expect(items.map((a) => a.assignmentId)).toContain(assignmentId);
  });

  test("B2B-SCOPE-04 không thu hẹp sang lớp khác khi lớp đang có bài được", async () => {
    const refused = await failure(
      api("PUT", `/teacher/local-contents/contexts/${wide.id}`, {
        token: teacher.accessToken,
        body: { contentScope: "CLASS_ONLY", classIds: [otherClassId] },
      }),
    );
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toContain(f.className);
    const still = await api<Item>("GET", `/teacher/local-contents/contexts/${wide.id}`, { token: teacher.accessToken });
    expect(still.contentScope).toBe("SCHOOL_WIDE");
  });

  test("B2B-SCOPE-05 thu hẹp nhưng vẫn giữ lớp đang có bài thì được", async () => {
    const narrowed = await api<Item>("PUT", `/teacher/local-contents/contexts/${wide.id}`, {
      token: teacher.accessToken,
      body: { contentScope: "CLASS_ONLY", classIds: [f.classId, otherClassId] },
    });
    expect(narrowed.contentScope).toBe("CLASS_ONLY");
    await api("PUT", `/teacher/local-contents/contexts/${wide.id}`, {
      token: teacher.accessToken,
      body: { contentScope: "SCHOOL_WIDE", classIds: [] },
    });
  });

  test("B2B-SCOPE-06 quản trị trường không ẩn được nội dung đang được giao", async () => {
    const refused = await failure(
      api("PUT", `/school-admin/local-contents/contexts/${wide.id}/status`, {
        token: schoolAdmin.accessToken,
        body: { status: "INACTIVE" },
      }),
    );
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toMatch(/hủy bài tập/);
  });

  test("B2B-SCOPE-07 hủy bài tập rồi thì ẩn được, học sinh không còn thấy", async () => {
    await api("PUT", `/teacher/assignments/${assignmentId}`, { token: teacher.accessToken, body: { status: "CANCELLED" } });
    await api("PUT", `/school-admin/local-contents/contexts/${wide.id}/status`, {
      token: schoolAdmin.accessToken,
      body: { status: "INACTIVE" },
    });
    const list = await api<Page<Item>>("GET", "/student/local-contents/contexts?size=100", { token: student.accessToken });
    expect(list.content.map((c) => c.id)).not.toContain(wide.id);
  });

  test.afterAll(async () => {
    // Leave the shared test school tidy: drop what this suite created (best effort).
    const del = (path: string, token: string) => api("DELETE", path, { token }).catch(() => undefined);
    if (hero) await del(`/teacher/local-contents/characters/${hero.id}`, teacher.accessToken);
    for (const c of [wide, mine, other]) if (c) await del(`/teacher/local-contents/contexts/${c.id}`, teacher.accessToken);
  });
});
