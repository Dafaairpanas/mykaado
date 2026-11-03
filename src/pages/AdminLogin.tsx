import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { ShieldCheck, AlertCircle, ArrowLeft } from "lucide-react";

export default function AdminLogin() {
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  // Daftar email admin yang diizinkan (diset di .env / Vercel: VITE_ADMIN_EMAILS=emailanda@gmail.com)
  const allowedEmails = (import.meta.env.VITE_ADMIN_EMAILS || "")
    .split(",")
    .map((e: string) => e.trim().toLowerCase())
    .filter(Boolean);

  useEffect(() => {
    // Cek apakah sudah ada session aktif yang valid dari Supabase
    async function checkSession() {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user?.email) {
        const userEmail = session.user.email.toLowerCase();
        if (allowedEmails.length === 0 || allowedEmails.includes(userEmail)) {
          localStorage.setItem("admin_auth", "true");
          localStorage.setItem("admin_email", userEmail);
          navigate("/adminadit");
        } else {
          setError(`Akses ditolak: Akun ${userEmail} tidak terdaftar dalam whitelist admin.`);
          await supabase.auth.signOut();
          localStorage.removeItem("admin_auth");
          localStorage.removeItem("admin_email");
        }
      } else {
        localStorage.removeItem("admin_auth");
        localStorage.removeItem("admin_email");
      }
    }
    checkSession();
  }, [navigate]);

  // Login via Google OAuth
  const handleGoogleLogin = async () => {
    setError(null);
    setIsLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin + "/adminadit",
        },
      });
      if (error) throw error;
    } catch (err: any) {
      setError(err.message || "Gagal membuka login Google. Pastikan Google Provider sudah diaktifkan di Supabase.");
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 mt-16 sm:mt-24">
      <Card className="p-6 sm:p-8 border-[length:var(--bw-sm)] border-[var(--color-border-main)] shadow-[4px_4px_0px_var(--color-shadow-main)] bg-[var(--color-bg-card)]">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-full bg-[var(--color-accent)]/20 border-2 border-[var(--color-accent)] flex items-center justify-center mb-3">
            <ShieldCheck className="w-6 h-6 text-[var(--color-accent)]" />
          </div>
          <h1 className="text-2xl font-black text-[var(--color-text-main)]">Admin Portal</h1>
          <p className="text-xs sm:text-sm text-[var(--color-text-muted)] mt-1">
            Autentikasi aman akun terdaftar untuk mengelola master data MyKaado.
          </p>
        </div>

        {error && (
          <div className="mb-5 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-300 text-red-600 dark:text-red-400 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-4">
          {/* Tombol Utama: Google OAuth Only */}
          <Button
            type="button"
            onClick={handleGoogleLogin}
            disabled={isLoading}
            className="w-full py-3.5 flex items-center justify-center gap-2.5 font-extrabold text-sm bg-[var(--color-bg-card)] hover:bg-[var(--color-bg-nav)] text-[var(--color-text-main)] border-[length:var(--bw-sm)] border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] active:translate-y-0.5 transition-all"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>{isLoading ? "Menghubungkan ke Google..." : "Masuk dengan Akun Google"}</span>
          </Button>

          <p className="text-[11px] text-center text-[var(--color-text-muted)] pt-2 leading-relaxed">
            Hanya akun Google yang didaftarkan di whitelist yang memiliki hak akses untuk mengedit data.
          </p>
        </div>

        <div className="mt-6 pt-4 border-t border-[var(--color-border-main)]/10 text-center">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Beranda</span>
          </button>
        </div>
      </Card>
    </div>
  );
}