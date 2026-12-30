import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="max-w-xl mx-auto px-4 py-24 text-center space-y-4">
      <div className="text-7xl font-extrabold text-primary">404</div>
      <h1 className="text-2xl font-extrabold text-ink">{t("notfound.title")}</h1>
      <p className="text-sm text-ink-secondary">{t("notfound.desc")}</p>
      <Link to="/" className="inline-flex rounded-md bg-primary text-white font-bold px-6 py-3 text-sm">
        {t("notfound.go_home")}
      </Link>
    </div>
  );
}
