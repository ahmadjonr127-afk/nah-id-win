import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Logo } from "./Logo";

export function Footer() {
  const { t } = useTranslation();

  return (
    <footer className="mt-20 border-t border-line bg-surface pb-20 md:pb-8">
      <div className="max-w-7xl mx-auto px-4 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
        <div className="space-y-3.5">
          <Logo />
          <p className="text-sm text-ink-secondary leading-relaxed">
            {t("brand_tagline")}. {t("footer.desc")}
          </p>
          <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 text-primary px-3 py-1 text-[11px] font-bold">
            <i className="fa-solid fa-graduation-cap" aria-hidden="true" />
            <span>{t("common.edu_project")}</span>
          </div>
        </div>

        <div>
          <h4 className="font-extrabold text-ink text-sm mb-3.5">{t("catalog")}</h4>
          <ul className="space-y-2.5 text-sm text-ink-secondary">
            <li><Link to="/catalog?category_slug=smartphones" className="hover:text-primary transition-colors">{t("footer.smartphones")}</Link></li>
            <li><Link to="/catalog?category_slug=laptops" className="hover:text-primary transition-colors">{t("footer.laptops")}</Link></li>
            <li><Link to="/catalog?category_slug=gaming" className="hover:text-primary transition-colors">{t("footer.gaming")}</Link></li>
            <li><Link to="/catalog?category_slug=tv-audio" className="hover:text-primary transition-colors">{t("footer.tv_audio")}</Link></li>
            <li><Link to="/catalog?product_type=manga" className="hover:text-primary transition-colors">{t("footer.manga_jjk")}</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="font-extrabold text-ink text-sm mb-3.5">{t("footer.buyers")}</h4>
          <ul className="space-y-2.5 text-sm text-ink-secondary">
            <li><Link to="/cart" className="hover:text-primary transition-colors">{t("cart")}</Link></li>
            <li><Link to="/checkout" className="hover:text-primary transition-colors">{t("footer.checkout_link")}</Link></li>
            <li><Link to="/compare" className="hover:text-primary transition-colors">{t("compare")}</Link></li>
            <li><Link to="/favorites" className="hover:text-primary transition-colors">{t("favorites")}</Link></li>
            <li><Link to="/profile" className="hover:text-primary transition-colors">{t("footer.profile_cards")}</Link></li>
          </ul>
        </div>

        <div className="space-y-3.5">
          <h4 className="font-extrabold text-ink text-sm">{t("footer.payments_security")}</h4>
          <div className="flex flex-wrap gap-1.5">
            {["Uzcard", "Humo", "Visa", "Mastercard", "3DS OTP", "Cash"].map((m) => (
              <span
                key={m}
                className="px-2.5 py-1 rounded-lg border border-line bg-canvas text-[11px] font-bold text-ink"
              >
                {m}
              </span>
            ))}
          </div>
          <p className="text-xs text-ink-secondary">
            {t("footer.promos")}:{" "}
            <code className="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-bold">NEWYEAR</code>{" "}
            <code className="px-1.5 py-0.5 rounded bg-pine/10 text-pine font-bold">ROCKBRO</code>{" "}
            <code className="px-1.5 py-0.5 rounded bg-crimson/10 text-crimson font-bold">JUJUTSU10</code>
          </p>
          <p className="text-xs text-ink-secondary flex items-center gap-1.5">
            <i className="fa-solid fa-phone text-primary" aria-hidden="true" />
            <span>+998 (71) 200-00-27 • Asia/Tashkent</span>
          </p>
        </div>
      </div>

      <div className="border-t border-line py-4 px-4 text-center text-xs text-ink-secondary">
        {t("footer.copyright")}
      </div>
    </footer>
  );
}
