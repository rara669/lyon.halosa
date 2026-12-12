import { Skyline } from "./Skyline";
import { SiteFooterText } from "./SiteFooterText";
import styles from "./SiteFooter.module.css";

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <Skyline className={styles.skyline} />
      <div className={styles.inner}>
        {/* en anglais sur /en, en français ailleurs */}
        <SiteFooterText sourcesClassName={styles.sources} />
      </div>
    </footer>
  );
}
