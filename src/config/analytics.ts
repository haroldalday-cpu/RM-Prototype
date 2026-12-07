/**
 * Progress analytics settings (PRD F8). Every value here is a default
 * TO CONFIRM WITH THE SLP CONSULTANT (PRD section 12).
 */
export const ANALYTICS = {
  /** Sessions needed before a trend is shown. */
  minSessionsForTrend: 3,
  /** Plateau: no improvement above `plateauThreshold` points over the last N sessions. */
  plateauWindow: 3,
  plateauThreshold: 5,
  /**
   * Sessions all at or above this % correct are not called a plateau: the
   * child is at ceiling, not stuck.
   */
  ceilingPercent: 90,
  /** Slope (points per session) between -this and +this reads as "steady". */
  steadySlope: 2,
  /** ML method: the child needs this many sessions for the sound... */
  mlMinChildSessions: 5,
  /** ...and the model needs this many training rows (session-to-next-session pairs). */
  mlMinTrainingRows: 30,
  /** Rating mix is taken over this many most recent sessions. */
  recentSessions: 3,
} as const;

export const DECISION_SUPPORT_LABEL = "Decision support. The SLP decides.";
