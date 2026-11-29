import { Skeleton } from "@fellowship/ui";
import styles from "@/components/common/PageSkeleton.module.sass";

// A Mesa carregando: cabeçalho e o palco (não a lista de mensagens de um canal).
export default function Loading() {
  return (
    <div className={styles.body} aria-busy="true">
      <span role="status" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" }}>
        Carregando a Mesa…
      </span>
      <div className={styles.mesaHeader} aria-hidden="true">
        <Skeleton width={20} height={20} />
        <Skeleton width={70} height={16} />
        <Skeleton width={180} height={12} />
      </div>
      <div className={styles.mesaStage} aria-hidden="true">
        <Skeleton width="100%" height="100%" />
        <div className={styles.mesaBar}>
          <Skeleton width={120} height={44} />
          <Skeleton width={96} height={44} />
        </div>
      </div>
    </div>
  );
}
