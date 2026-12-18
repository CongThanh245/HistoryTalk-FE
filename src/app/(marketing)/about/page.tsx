import Image from "next/image";
import Link from "next/link";
import { BookOpenCheck, Clapperboard, Code2, Mail, MessagesSquare, Palette, School, ShieldCheck } from "lucide-react";
import { Container } from "@/components/marketing/container";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "/about",
  "Về chúng tôi | HistoryTalk",
  "Câu chuyện, sứ mệnh và đội ngũ đứng sau HistoryTalk: nền tảng học Lịch sử Việt Nam bằng trò chuyện với nhân vật lịch sử được tái hiện bằng AI.",
);

/** Team members, shown as portrait cards under the team's make-up. Roles are only written when known. */
type Member = { name: string; role?: string; group: "dev" | "design"; photo?: string; leader?: boolean };

const TEAM: Member[] = [
  { name: "Nguyễn Minh Trí", role: "Backend · AI Developer", group: "dev", photo: "/team/nguyen-minh-tri.webp", leader: true },
  { name: "Nguyễn Công Thành", role: "Frontend Developer", group: "dev", photo: "/team/nguyen-cong-thanh.webp" },
  { name: "Võ Đồng Đức Khải", role: "Backend · Tester", group: "dev", photo: "/team/vo-dong-duc-khai.webp" },
  { name: "Trần Quốc Dinh", role: "Backend · DevOps", group: "dev", photo: "/team/tran-quoc-dinh.webp" },
  { name: "Đỗ Quốc Bảo", role: "Backend · Tester", group: "dev", photo: "/team/do-quoc-bao.webp" },
  { name: "Nguyễn Hồng Bảo Ngọc", role: "Designer", group: "design", photo: "/team/nguyen-hong-bao-ngoc.webp" },
  { name: "Bảo Tuyên", role: "Designer", group: "design", photo: "/team/bao-tuyen.webp" },
];

const VALUES = [
  {
    icon: ShieldCheck,
    title: "Tôn trọng sử liệu",
    body: "Nhân vật trả lời dựa trên tư liệu đã được kiểm duyệt cho từng sự kiện, kèm trích dẫn nguồn để người học tự đối chiếu.",
  },
  {
    icon: MessagesSquare,
    title: "Học bằng trải nghiệm",
    body: "Trò chuyện với nhân vật, nghe kể chuyện có lựa chọn, xem diễn biến trận đánh trên bản đồ rồi ôn lại bằng câu đố.",
  },
  {
    icon: School,
    title: "Đồng hành cùng nhà trường",
    body: "Giáo viên soạn nội dung lịch sử địa phương cho lớp mình, nhà trường quản lý tài khoản và hạn mức dùng AI.",
  },
  {
    icon: BookOpenCheck,
    title: "Minh bạch về AI",
    body: "AI có thể sai. Chúng tôi luôn nói rõ điều đó và khuyến khích đối chiếu với sách giáo khoa, tư liệu chính thống.",
  },
];

const BUILT = [
  { icon: MessagesSquare, label: "Trò chuyện với nhân vật lịch sử bằng chữ, giọng nói và cuộc gọi" },
  { icon: Clapperboard, label: "Kịch bản kể chuyện tương tác cho từng sự kiện lịch sử" },
  { icon: BookOpenCheck, label: "Bản đồ trận đánh, câu đố và theo dõi tiến độ học tập" },
  { icon: School, label: "Không gian lớp học cho giáo viên, học sinh và nhà trường" },
];

/** The app's own character art, fanned out in the hero. */
const PORTRAITS = [
  { src: "/ngo_quyen_2D.jpg", name: "Ngô Quyền", rotate: "-8deg", x: "0%", y: "10%" },
  { src: "/ly_thuong_kiet_2D.jpg", name: "Lý Thường Kiệt", rotate: "-2deg", x: "24%", y: "0%" },
  { src: "/le_loi_2D.jpg", name: "Lê Lợi", rotate: "4deg", x: "48%", y: "8%" },
  { src: "/quang_trung_2D.jpg", name: "Quang Trung", rotate: "9deg", x: "70%", y: "20%" },
];

/** Grid lines, like the Features hero. */
const gridBg =
  "pointer-events-none absolute inset-0 opacity-60 bg-[linear-gradient(var(--border-default)_1px,transparent_1px),linear-gradient(90deg,var(--border-default)_1px,transparent_1px)] bg-size-[72px_72px]";
/** Copper drum (trống đồng) pattern, faint, as on the home page. */
const drumBg = "pointer-events-none absolute bg-[url('/copper_drum_pattern.webp')] bg-contain bg-no-repeat";

const eyebrow = "mb-4 block text-[11px] font-bold uppercase tracking-[0.1em] text-(--gold-on-light)";

export default function AboutPage() {
  const developers = TEAM.filter((m) => m.group === "dev");
  const designers = TEAM.filter((m) => m.group === "design");

  return (
    <>
      {/* ── Hero ── */}
      <section className="relative overflow-hidden pb-16 pt-8 md:pb-24 md:pt-10">
        <div className={gridBg} aria-hidden="true" />
        <Container className="relative z-10 grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="max-w-3xl">
            <span className={eyebrow}>Về chúng tôi</span>
            <h1 className="archive-title mb-6 text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.1]">
              Để lịch sử được <span className="text-(--accent-gold)">kể lại bằng chính người trong cuộc</span>
            </h1>
            <p className="max-w-2xl text-lg leading-relaxed text-(--text-secondary)">
              HistoryTalk là nền tảng học Lịch sử Việt Nam bằng trải nghiệm: người học trò chuyện với nhân vật lịch sử được
              tái hiện bằng AI, đi qua từng sự kiện như một hành trình có cảm xúc và lựa chọn.
            </p>
          </div>
          {/* Fanned portraits of the characters learners talk to. */}
          <div className="relative mx-auto h-[300px] w-full max-w-[520px] sm:h-[380px]" aria-hidden="true">
            {PORTRAITS.map((p) => (
              <div
                key={p.src}
                className="absolute w-[34%] overflow-hidden rounded-sm border border-(--text-primary) bg-(--bg-surface) shadow-[var(--shadow-soft)]"
                style={{ left: p.x, top: p.y, transform: `rotate(${p.rotate})` }}
              >
                <div className="relative aspect-[3/4]">
                  <Image src={p.src} alt="" fill sizes="(min-width: 1024px) 180px, 34vw" className="object-cover" />
                </div>
                <p className="border-t border-(--text-primary) px-2 py-1.5 text-center font-display text-[13px] font-extrabold">{p.name}</p>
              </div>
            ))}
          </div>
        </Container>
      </section>

      {/* ── Story ── */}
      <section className="relative overflow-hidden border-y border-(--text-primary) bg-(--bg-surface) py-16 md:py-24">
        <div className={`${drumBg} -left-40 -top-24 h-[520px] w-[520px] opacity-[0.07]`} aria-hidden="true" />
        <Container className="relative grid gap-10 md:grid-cols-[1fr_1.2fr] md:gap-16">
          <div>
            <span className={eyebrow}>Câu chuyện</span>
            <h2 className="archive-title text-[clamp(28px,3.5vw,44px)]">Vì sao có HistoryTalk</h2>
          </div>
          <div className="space-y-5 text-[17px] leading-relaxed text-(--text-secondary)">
            <p>
              Lịch sử thường đến với học sinh dưới dạng những mốc năm cần thuộc để vượt qua bài kiểm tra. Con người, niềm tin
              và cái giá phía sau mỗi quyết định dần bị lược bớt, và môn học trở thành gánh nặng.
            </p>
            <p>
              Chúng tôi muốn đảo ngược điều đó: thay vì đọc về Ngô Quyền, người học có thể hỏi chính ông vì sao chọn sông Bạch
              Đằng làm trận địa. Thay vì học thuộc diễn biến, có thể xem trận đánh diễn ra trên bản đồ, từng giai đoạn một.
            </p>
            <blockquote className="border-l-2 border-(--accent-gold) pl-5 font-medium italic text-(--text-primary)">
              &ldquo;Học sinh chỉ chán học Lịch sử trên trường chứ không học sinh nào chán lịch sử dân tộc cả!&rdquo;
            </blockquote>
          </div>
        </Container>
      </section>

      {/* ── Values ── */}
      <section className="relative overflow-hidden py-16 md:py-24">
        <div className={gridBg} aria-hidden="true" />
        <Container className="relative">
          <div className="mb-10 max-w-2xl md:mb-14">
            <span className={eyebrow}>Điều chúng tôi theo đuổi</span>
            <h2 className="archive-title text-[clamp(28px,3.5vw,44px)]">Sứ mệnh và giá trị</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {VALUES.map(({ icon: Icon, title, body }, i) => (
              <div
                key={title}
                className="relative overflow-hidden rounded-sm border border-(--text-primary) bg-(--bg-surface) p-6 transition-transform duration-200 hover:-translate-y-1 hover:shadow-[var(--shadow-soft)]"
              >
                <span
                  className="pointer-events-none absolute -right-2 -top-4 font-display text-[88px] font-extrabold leading-none text-(--accent-gold) opacity-10"
                  aria-hidden="true"
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="relative mb-5 grid h-11 w-11 place-items-center rounded-sm bg-(--accent-gold) text-white">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mb-2 font-display text-lg font-extrabold">{title}</h3>
                <p className="text-[15px] leading-relaxed text-(--text-secondary)">{body}</p>
              </div>
            ))}
          </div>
        </Container>
      </section>

      {/* ── Team ── */}
      <section className="relative overflow-hidden border-y border-(--text-primary) bg-(--bg-surface) py-16 md:py-24">
        <div className={`${drumBg} -bottom-48 -right-40 h-[560px] w-[560px] opacity-[0.07]`} aria-hidden="true" />
        <Container className="relative">
          <div className="mb-10 max-w-2xl md:mb-14">
            <span className={eyebrow}>Đội ngũ</span>
            <h2 className="archive-title mb-4 text-[clamp(28px,3.5vw,44px)]">Những người đứng sau HistoryTalk</h2>
            <p className="text-[17px] leading-relaxed text-(--text-secondary)">
              Một nhóm nhỏ cùng xây HistoryTalk từ đầu: từ ứng dụng web, ứng dụng di động, máy chủ cho đến dịch vụ AI, cùng các
              designer đồng hành về hình ảnh và giao diện.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <TeamGroup
              icon={Code2}
              count={5}
              title="Thành viên phát triển"
              body="Thiết kế sản phẩm, xây dựng web, mobile, máy chủ và dịch vụ AI."
              members={[]}
            />
            <TeamGroup
              icon={Palette}
              count={2}
              title="Designer hỗ trợ"
              body="Đồng hành về hình ảnh và giao diện của HistoryTalk."
              members={[]}
            />
          </div>

          {/* Portrait cards: the developers (team leader first), then the designers on their own row, same size. */}
          <MemberCards members={developers} />
          {designers.length > 0 && <MemberCards members={designers} />}
        </Container>
      </section>

      {/* ── What we built ── */}
      <section className="py-16 md:py-24">
        <Container className="grid gap-10 md:grid-cols-[1fr_1.2fr] md:gap-16">
          <div>
            <span className={eyebrow}>Sản phẩm</span>
            <h2 className="archive-title mb-8 text-[clamp(28px,3.5vw,44px)]">Những gì chúng tôi đã xây</h2>
            <div className="relative max-w-md">
              <div className="absolute -bottom-3 -right-3 h-full w-full rounded-sm border border-(--accent-gold)" aria-hidden="true" />
              <div className="relative aspect-square overflow-hidden rounded-sm border border-(--text-primary)">
                <Image
                  src="/history-talk-ui.jpg"
                  alt="Minh họa học sinh trò chuyện với Ngô Quyền về trận Bạch Đằng trên HistoryTalk"
                  fill
                  sizes="(min-width: 768px) 448px, 100vw"
                  className="object-cover"
                />
              </div>
            </div>
          </div>
          <ul className="self-center divide-y divide-(--border-default) border-y border-(--border-default)">
            {BUILT.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-4 py-4 text-[16px] text-(--text-primary)">
                <Icon className="h-5 w-5 shrink-0 text-(--accent-gold)" aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* ── Contact ── */}
      <section className="pb-20 md:pb-28">
        <Container>
          <div className="relative flex flex-col items-start justify-between gap-6 overflow-hidden rounded-sm border border-(--text-primary) bg-(--text-primary) p-8 text-(--text-inverse) md:flex-row md:items-center md:p-12">
            <Image src="/war.jpg" alt="" fill sizes="100vw" className="object-cover opacity-20 mix-blend-luminosity" aria-hidden="true" />
            <div className="absolute inset-0 bg-gradient-to-r from-(--text-primary) via-(--text-primary)/85 to-(--text-primary)/40" aria-hidden="true" />
            <div className="relative">
              <h2 className="mb-2 font-display text-[clamp(24px,3vw,36px)] font-extrabold leading-tight">
                Cùng làm cho giờ Lịch sử sống động hơn
              </h2>
              <p className="flex items-center gap-2 opacity-80">
                <Mail className="h-4 w-4" aria-hidden="true" />
                <a href="mailto:hello@historytalk.vn" className="underline-offset-4 hover:underline">hello@historytalk.vn</a>
              </p>
            </div>
            <div className="relative flex flex-wrap gap-3">
              <Link href="/characters" className="btn-crimson">Trải nghiệm ngay</Link>
              <Link
                href="/for-schools"
                className="inline-flex items-center rounded-sm border border-(--text-inverse) px-5 py-2.5 text-sm font-bold uppercase tracking-[0.08em] transition-colors hover:bg-(--text-inverse) hover:text-(--text-primary)"
              >
                Cho trường học
              </Link>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}

function TeamGroup({
  icon: Icon,
  count,
  title,
  body,
  members,
}: {
  icon: typeof Code2;
  count: number;
  title: string;
  body: string;
  members: typeof TEAM;
}) {
  return (
    <div className="rounded-sm border border-(--text-primary) bg-(--bg-main) p-6 md:p-8">
      <div className="mb-4 flex items-center gap-4">
        <span className="font-display text-[56px] font-extrabold leading-none text-(--accent-gold)">{count}</span>
        <div>
          <p className="flex items-center gap-2 font-display text-xl font-extrabold">
            <Icon className="h-5 w-5" aria-hidden="true" /> {title}
          </p>
          <p className="text-[15px] text-(--text-secondary)">{body}</p>
        </div>
      </div>
      {members.length > 0 && (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {members.map((m) => (
            <li key={m.name} className="flex items-center gap-3 rounded-sm border border-(--border-default) bg-(--bg-surface) p-3">
              {m.photo ? (
                // eslint-disable-next-line @next/next/no-img-element -- static team photo
                <img referrerPolicy="no-referrer" src={m.photo} alt={m.name} className="h-14 w-14 shrink-0 rounded-sm object-cover object-top" />
              ) : (
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-sm bg-(--accent-gold) font-display text-lg font-extrabold text-white">
                  {m.name.charAt(0)}
                </span>
              )}
              <span className="min-w-0">
                <span className="block truncate font-semibold">{m.name}</span>
                <span className="block truncate text-[13px] text-(--text-muted)">{m.role}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MemberCards({ members }: { members: Member[] }) {
  return (
    <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
      {members.map((m) => (
        <li key={m.name} className="overflow-hidden rounded-sm border border-(--text-primary) bg-(--bg-main)">
          <div className="relative aspect-[3/4] bg-(--bg-deep)">
            {m.photo && (
              <Image src={m.photo} alt={m.name} fill sizes="(min-width: 1024px) 240px, (min-width: 640px) 30vw, 45vw" className="object-cover object-top" />
            )}
            {m.leader && (
              <span className="absolute left-2 top-2 rounded-sm bg-(--accent-gold) px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] text-white">
                Leader
              </span>
            )}
          </div>
          <div className="border-t border-(--text-primary) px-3 py-2.5">
            <p className="font-display text-[15px] font-extrabold leading-tight">{m.name}</p>
            <p className="mt-0.5 text-[13px] text-(--text-muted)">
              {m.leader && "Leader · "}
              {m.role ?? "Thành viên phát triển"}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
