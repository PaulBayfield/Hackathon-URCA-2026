import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSessionMeter } from '../../../components';
import { FkppSim, type SimParams } from '../sim/fkpp';
import { crowdSampler } from './hooks';

export interface LiveSimOptions {
  /** Secondes réelles pour aller de 0 à T. */
  runS?: number;
  /** Pause à T avant de relancer. */
  holdS?: number;
  reduced: boolean;
  /** Énergie mesurée d'un pas (J) : ajoutée au compteur de session. */
  perStepJ?: number | null;
  /** Appelé à chaque image avec t (après avance). */
  onTick?: (t: number, sim: FkppSim) => void;
}

/**
 * Solveur Fisher-KPP du Récit branché sur une <CellCrowd> : `onFrame` avance
 * la simulation (seulement quand la foule est visible), `sample` lit u.
 * Changer `params` relance depuis u0 : la foule réagit, sans fondu.
 * En mouvement réduit, la simulation est calculée d'un coup jusqu'à T.
 */
export function useLiveSim(N: number, params: SimParams, { runS = 9.5, holdS = 2.4, reduced, perStepJ = null, onTick }: LiveSimOptions) {
  const sim = useMemo(() => new FkppSim(params, N), [N]); // eslint-disable-line react-hooks/exhaustive-deps
  const field = useRef({ u: sim.u, N });
  const sample = useMemo(() => crowdSampler(() => field.current), []);
  const state = useRef({ acc: 0, hold: 0 });
  const meter = useSessionMeter();
  const live = useRef({ add: meter.add, perStepJ, onTick, runS, holdS });
  live.current = { add: meter.add, perStepJ, onTick, runS, holdS };
  const [frameKey, setFrameKey] = useState(0);

  useEffect(() => {
    sim.reset(params);
    state.current = { acc: 0, hold: 0 };
    if (reduced) {
      while (!sim.done) sim.advance();
      live.current.onTick?.(sim.t, sim);
      setFrameKey((k) => k + 1);
    }
  }, [sim, params, reduced]);

  const onFrame = useCallback(
    (dt: number) => {
      const st = state.current;
      const L = live.current;
      if (!sim.done) {
        st.acc += dt * (sim.params.nt / L.runS);
        let n = 0;
        while (st.acc >= 1 && !sim.done) {
          sim.advance();
          st.acc -= 1;
          n++;
        }
        if (n && L.perStepJ != null) L.add('sim:recit', 'Simulation Fisher-KPP du Récit', L.perStepJ * n);
      } else {
        st.hold += dt;
        if (st.hold > L.holdS) {
          st.hold = 0;
          st.acc = 0;
          sim.reset();
        }
      }
      L.onTick?.(sim.t, sim);
    },
    [sim],
  );

  return { sim, sample, onFrame, frameKey };
}
