/**
 * « Protocole » (DESIGN §7.3) sur menthe : 5 fiches-autocollants empilées,
 * légèrement décalées (±1°), qui s'ouvrent en accordéon (grid-template-rows
 * 0fr → 1fr, 320 ms). Tous les chiffres viennent de results.json.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  TOOL_LABEL,
  energyJ,
  excludedRuns,
  formatCO2,
  formatDate,
  formatInt,
  formatIntensity,
  formatNumber,
  formatPercent,
  formatPower,
  jToCo2G,
  useDataSource,
  type AsyncState,
  type EquivalentsFile,
  type ResultsFile,
  type Run,
  type Tool,
} from '../../data';
import { Bubble, HandNote, Machine, Picto, Reveal, Stamp } from '../../components';
import { runLabel } from '../../lib/algos';
import { easeOut, staggerDelay } from '../../lib/motion';
import styles from './Protocol.module.css';

function Tex({ src, block = true }: { src: string; block?: boolean }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(src, { displayMode: block, throwOnError: false, output: 'html' });
    } catch {
      return src;
    }
  }, [src, block]);
  return <span className={block ? styles.texBlock : styles.texInline} dangerouslySetInnerHTML={{ __html: html }} />;
}

const num = (v: number) => String(v).replace('.', '{,}');

export function Protocol({
  results,
  run,
  tool,
  equivalents,
  onOpen,
}: {
  results: ResultsFile;
  run: Run;
  tool: Tool;
  equivalents: AsyncState<EquivalentsFile>;
  onOpen: (r: Run) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const source = useDataSource();
  const { problem: p, protocol: pr, hardware: hw } = results;
  const excluded = excludedRuns(results);
  const cp = p.reference.controlPoints;

  const panels: { title: string; kicker: string; body: ReactNode }[] = [
    {
      title: 'Le problème',
      kicker: 'Fisher-KPP sur [0,1]²',
      body: (
        <>
          <Tex src={String.raw`\frac{\partial u}{\partial t} = D\,\Delta u + \rho\,u(1-u),\qquad u_0 = A\,e^{-\frac{(x-0{,}5)^2+(y-0{,}5)^2}{2\sigma^2}}`} />
          <p>
            u est la densité de cellules tumorales, D leur diffusion dans le tissu, ρ leur prolifération. u = 0 au bord
            (Dirichlet). Les trois méthodes résolvent exactement ce problème, avec les mêmes paramètres.
          </p>
          <dl className={styles.params}>
            <div><dt>D</dt><dd className="u-num">{formatNumber(p.D, { sig: 3 })}</dd></div>
            <div><dt>ρ</dt><dd className="u-num">{formatNumber(p.rho, { sig: 3 })}</dd></div>
            <div><dt>T</dt><dd className="u-num">{formatNumber(p.T, { sig: 3 })}</dd></div>
            <div><dt>σ</dt><dd className="u-num">{formatNumber(p.sigma, { sig: 3 })}</dd></div>
            <div><dt>A</dt><dd className="u-num">{formatNumber(p.A, { sig: 3 })}</dd></div>
            <div><dt>n</dt><dd className="u-num">{pr.grids.join(', ')}</dd></div>
            <div><dt>nt</dt><dd className="u-num">{pr.timeSteps.join(', ')}</dd></div>
            <div><dt>configs</dt><dd className="u-num">{pr.configMode === 'pairs' ? '3 couples' : `${pr.grids.length * pr.timeSteps.length} combinaisons`}</dd></div>
          </dl>
          {p.sanity && (
            <p className={styles.facts}>
              Contrôle du problème, à t = {formatNumber(p.T, { sig: 2 })} : max u ={' '}
              <b className="u-num">{formatNumber(p.sanity.maxU, { decimals: 2 })}</b>, rayon de la tumeur (u &gt; 0,5) ≈{' '}
              <b className="u-num">{formatNumber(p.sanity.radius, { decimals: 2 })}</b>, sur le premier anneau de nœuds intérieurs (à
              h du bord, où u = 0) u ≤{' '}
              <b className="u-num">{formatNumber(p.sanity.boundaryMaxU, { sig: 2 })}</b> : la condition de Dirichlet ne
              freine pas la croissance.
            </p>
          )}
        </>
      ),
    },
    {
      title: 'La référence',
      kicker: `u_ref : ${p.reference.algo === 'algo1' ? 'DF' : p.reference.algo} n = ${p.reference.n}, nt = ${p.reference.nt}`,
      body: (
        <div className={styles.refGrid}>
          <div>
            <p>
              u_ref est le run le plus fin des différences finies (n = {p.reference.n}, nt = {p.reference.nt}), exporté
              sur {cp} × {cp} points de contrôle x = i/{cp - 1}, y = j/{cp - 1}.
            </p>
            <p>
              Les éléments finis interpolent leur solution P1 sur ces mêmes points ; le PINN est simplement évalué en ces{' '}
              {formatInt(cp * cp)} points. C’est aussi le coût mesuré pour son « évaluation ».
            </p>
          </div>
          <ControlPoints cp={cp} />
        </div>
      ),
    },
    {
      title: 'Le contrôle de justesse',
      kicker: `seuil ${formatPercent(p.validityThreshold, 2)}`,
      body: (
        <>
          <Tex src={String.raw`e = \frac{\lVert u - u_{ref} \rVert_2}{\lVert u_{ref} \rVert_2}\ \text{à}\ t = T, \qquad \text{valide si } e < ${num(p.validityThreshold * 100)}\,\%`} />
          <p>
            Un seul chiffre d’erreur par run, pour vérifier que le calcul est juste. Ce n’est pas un objectif : pas d’étude
            de convergence, pas de comparaison à précision égale. Un run qui échoue est exclu de toutes les comparaisons
            d’énergie.
          </p>
          {excluded.length ? (
            <ul className={styles.excluded}>
              {excluded.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => onOpen(r)}>
                    <span>{runLabel(results, r)}</span>
                    <Stamp run={r} size="sm" noTip />
                  </button>
                  {r.validation.reason && <span className={styles.reason}>{r.validation.reason}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.facts}>Aucun run exclu dans ce jeu de données.</p>
          )}
        </>
      ),
    },
    {
      title: 'La mesure',
      kicker: `${pr.repetitions} répétitions, on garde la médiane`,
      body: (
        <>
          <ol className={styles.steps}>
            <li>
              <b>Boucler les calculs courts.</b> Un run n = 32 dure quelques millisecondes ; on l’enchaîne{' '}
              <span className="u-num">loopCount</span> fois (de {formatInt(Math.min(...results.runs.map((r) => r.loopCount)))} à{' '}
              {formatInt(Math.max(...results.runs.map((r) => r.loopCount)))} selon le run) puis on divise.
            </li>
            <li>
              <b>Échantillonner à {pr.codecarbon.measurePowerSecs} s.</b> CodeCarbon <span className="u-num">measure_power_secs = {pr.codecarbon.measurePowerSecs}</span>{' '}
              (15 s par défaut), mode {pr.codecarbon.trackingMode} ; Joule Profiler lit les compteurs RAPL via {pr.jouleProfiler.backend} (
              {pr.jouleProfiler.raplDomains.join(', ')}).
            </li>
            <li>
              <b>{pr.idleSubtracted ? 'Soustraire le repos.' : 'Repos non soustrait.'}</b>
              {run.energy.codecarbon?.idlePowerW && (
                <> CodeCarbon : {idleText(run, 'codecarbon')}.</>
              )}
              {run.energy.jouleProfiler?.idlePowerW && <> Joule Profiler : {idleText(run, 'jouleProfiler')}.</>}
            </li>
            <li>
              <b>Répéter {pr.repetitions} fois, garder la médiane.</b> {pr.threads} threads pour tous, SEED = {pr.seed}.
            </li>
          </ol>
          <dl className={styles.machine}>
            <div><dt>Processeur</dt><dd>{hw.cpuModel}</dd></div>
            <div><dt>Cœurs</dt><dd className="u-num">{hw.physicalCores} physiques, {hw.logicalCpus} logiques, {hw.ramGb} Go</dd></div>
            <div><dt>Système</dt><dd className="u-num">{hw.os}</dd></div>
            <div><dt>GPU</dt><dd>{hw.gpu ?? 'aucun : mesures CPU uniquement, PINN compris'}</dd></div>
            <div><dt>Outils</dt><dd className="u-num">CodeCarbon {pr.codecarbon.version ?? '?'}, Joule Profiler {pr.jouleProfiler.version ?? '?'}{hw.pythonVersion ? `, Python ${hw.pythonVersion}` : ''}</dd></div>
          </dl>
        </>
      ),
    },
    {
      title: 'Du kWh au CO₂',
      kicker: `${pr.codecarbon.countryIsoCode}, ${formatIntensity(pr.codecarbon.carbonIntensity)}`,
      body: <Co2Panel results={results} run={run} tool={tool} equivalents={equivalents} />,
    },
  ];

  return (
    <section className={`u-field-mint u-grain ${styles.section}`} aria-labelledby="labo-protocole" id="protocole">
      <div className={`u-wrap ${styles.inner}`}>
        <header className={styles.head}>
          <Reveal as="h2" id="labo-protocole">
            Comment on a obtenu chaque chiffre
          </Reveal>
          <p className="u-lede">Le problème, la référence, le contrôle, la mesure, puis le passage du kWh au CO₂. Ouvre une fiche.</p>
          <HandNote arrow="down-left" size="md" tilt={-3} className={styles.headNote} decorative>
            rien n’est inventé : tout vient de {source?.file ?? 'results.json'}
          </HandNote>
        </header>
        <div className={styles.body}>
        <div className={styles.list}>
          {panels.map((pn, k) => {
            const on = open === k;
            return (
              <Reveal key={pn.title} delay={staggerDelay(k)} className={styles.item} tilt={k % 2 ? 0.8 : -0.8}>
                <div className={styles.card} data-open={on || undefined}>
                  <h3 className={styles.itemHead}>
                    <button
                      type="button"
                      aria-expanded={on}
                      aria-controls={`proto-${k}`}
                      id={`proto-h-${k}`}
                      onClick={() => setOpen(on ? null : k)}
                    >
                      <span className={styles.itemTitle}>{pn.title}</span>
                      <span className={styles.kicker}>{pn.kicker}</span>
                      <span className={styles.chev} aria-hidden>
                        <Picto name="chevron" size={26} />
                      </span>
                    </button>
                  </h3>
                  <div id={`proto-${k}`} role="region" aria-labelledby={`proto-h-${k}`} className={styles.panel} data-open={on || undefined} inert={!on || undefined}>
                    <div className={styles.panelClip}>
                      <div className={styles.panelInner}>{pn.body}</div>
                    </div>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
        <aside className={styles.aside} aria-hidden>
          <Bubble tail="bottom-left" className={styles.asideBubble}>
            {pr.repetitions} essais, on garde la médiane{pr.idleSubtracted ? ', repos soustrait' : ''}. Promis.
          </Bubble>
          <Machine heat={0.2} size={190} screen={`${pr.repetitions} / ${pr.repetitions}`} progress={1} />
        </aside>
        </div>
        <p className={styles.download}>
          {source && (
            <a href={`${source.base}${source.file}`} download>
              Télécharger les données ({source.file})
            </a>
          )}
          <span className="u-num">
            générées le {formatDate(results.meta.generatedAt)} par {results.meta.generator}
            {results.meta.isMock ? ', chiffres provisoires' : ''}
          </span>
        </p>
      </div>
    </section>
  );
}

function idleText(run: Run, tool: Tool): string {
  const idle = run.energy[tool]?.idlePowerW;
  if (!idle) return '';
  return Object.entries(idle)
    .filter(([, w]) => w != null)
    .map(([k, w]) => `${k} ${formatPower(w!, 2)}`)
    .join(', ');
}

/** Points de contrôle 129 × 129 (un sur 8 dessiné) : DF, EF et PINN y sont tous évalués. */
function ControlPoints({ cp }: { cp: number }) {
  const stride = 8;
  const pts: { x: number; y: number; k: number }[] = [];
  let k = 0;
  for (let j = 0; j < cp; j += stride) for (let i = 0; i < cp; i += stride) pts.push({ x: i / (cp - 1), y: 1 - j / (cp - 1), k: k++ });
  const n = Math.ceil(cp / stride);
  return (
    <figure className={styles.cpFig}>
      <svg viewBox="-0.06 -0.06 1.12 1.12" role="img" aria-label={`Grille de ${cp} × ${cp} points de contrôle`}>
        <rect x={0} y={0} width={1} height={1} className={styles.cpBox} />
        {pts.map((p) => {
          const r = Math.hypot(p.x - 0.5, p.y - 0.5);
          return (
            <motion.circle
              key={p.k}
              cx={p.x}
              cy={p.y}
              r={0.011}
              className={styles.cpDot}
              data-in={r < 0.26 || undefined}
              initial={{ opacity: 0, scale: 0.6 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.4, ease: easeOut, delay: (Math.floor(p.k / n) + (p.k % n)) * 0.012 }}
            />
          );
        })}
        <circle cx={0.5} cy={0.5} r={0.26} className={styles.cpFront} />
      </svg>
      <figcaption>
        {cp} × {cp} points (un sur {stride} dessiné). Le cercle : le bord de la tumeur de référence.
      </figcaption>
    </figure>
  );
}

function Co2Panel({ results, run, tool, equivalents }: { results: ResultsFile; run: Run; tool: Tool; equivalents: AsyncState<EquivalentsFile> }) {
  const pr = results.protocol;
  const J = energyJ(run, tool);
  const refs = equivalents.status === 'ready' ? equivalents.data.carbonIntensities : [];
  const max = Math.max(pr.codecarbon.carbonIntensity, ...refs.map((r) => r.value));
  return (
    <>
      <Tex src={String.raw`\text{CO}_2\,[\text{g}] = \frac{E\,[\text{J}]}{3{,}6\times10^{6}} \times I\,[\text{g/kWh}],\qquad I = ${num(pr.codecarbon.carbonIntensity)}`} />
      <p>
        On compare d’abord en kWh, puis on convertit avec un pays fixé ({pr.codecarbon.countryIsoCode}, mode{' '}
        {pr.codecarbon.offline ? 'offline' : 'online'}) : l’intensité ne dépend pas de la localisation détectée, et la même
        valeur s’applique aux deux instruments.
      </p>
      {refs.length > 0 && J != null && (
        <div className={styles.intens}>
          <span className={styles.intTitle}>
            Le même calcul ({TOOL_LABEL[tool]}) selon le mix électrique
          </span>
          {refs.map((r, k) => (
            <div key={r.id} className={styles.intRow} data-used={Math.abs(r.value - pr.codecarbon.carbonIntensity) < 1e-6 || undefined}>
              <span className={styles.intLabel} title={r.source}>
                {r.label}
                {r.year ? ` (${r.year})` : ''}
              </span>
              <span className={styles.intBar}>
                <motion.span
                  style={{ width: `${(r.value / max) * 100}%`, transformOrigin: 'left center' }}
                  initial={{ scaleX: 0.02 }}
                  whileInView={{ scaleX: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 1.1, ease: easeOut, delay: staggerDelay(k, 0.14) }}
                />
              </span>
              <span className="u-num">{formatIntensity(r.value)}</span>
              <span className={`${styles.intCo2} u-num`}>{formatCO2(jToCo2G(J, r.value))}</span>
            </div>
          ))}
        </div>
      )}
      <p className={styles.facts}>Source utilisée : {pr.codecarbon.carbonIntensitySource}.</p>
    </>
  );
}
