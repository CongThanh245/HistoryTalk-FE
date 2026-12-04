import AuthForm from "@/components/auth/AuthForm";

export const metadata = {
  title: "Đăng nhập | HistoryTalk",
  description: "Đăng nhập vào HistoryTalk để khám phá lịch sử qua cuộc trò chuyện",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  return <AuthForm mode="login" nextPath={typeof next === "string" ? next : null} />;
}
