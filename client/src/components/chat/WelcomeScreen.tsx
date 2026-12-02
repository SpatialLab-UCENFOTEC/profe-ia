import { motion } from "motion/react";
import { Fragment } from "react";
import { SUGGESTIONS } from "../../constants";
import { dropIn, pressable, riseIn, stagger } from "../../motion";
import type { CatalogSceneSummary } from "../../types";

export function WelcomeScreen({
  onSuggestion,
  scenes,
  onScene,
  disabled,
}: {
  onSuggestion: (suggestion: string) => void;
  scenes: CatalogSceneSummary[];
  onScene: (scene: CatalogSceneSummary) => void;
  disabled: boolean;
}) {
  return (
    <motion.div className="welcome" variants={stagger(0.08, 0.15)} initial="hidden" animate="show" exit={{ opacity: 0, y: -20, transition: { duration: 0.2 } }}>
      <motion.div className="welcome-icon" variants={dropIn}><img src="/university-logo.png" alt="Logo de la universidad" /></motion.div>
      <motion.p className="eyebrow" variants={riseIn}>SpatialLab</motion.p>
      <motion.h2 variants={riseIn}>Describe el mundo que quieres crear</motion.h2>
      <motion.p variants={riseIn}>ProfeIA escribe la experiencia, te explica cada decisión y la muestra mientras se está construyendo.</motion.p>
      <motion.div className="suggestions" variants={stagger(0.07, 0.05)}>
        {SUGGESTIONS.map((suggestion) => (
          <motion.button key={suggestion} variants={riseIn} onClick={() => onSuggestion(suggestion)} {...pressable}>
            {suggestion}
          </motion.button>
        ))}
      </motion.div>
      {scenes.length > 0 && (
        <motion.section className="scene-catalog" variants={riseIn} aria-labelledby="scene-catalog-title">
          <h3 id="scene-catalog-title">Cada experiencia parte de una escena base con interfaz, trivia y un cubo de ejemplo. Puedes verla antes de pedir el tema.</h3>
          <div className="scene-chips">
            {scenes.map((scene) => (
              // La descripción va fuera del botón: así el nombre accesible es solo el título.
              <Fragment key={scene.id}>
                <button type="button" disabled={disabled} onClick={() => onScene(scene)} aria-describedby={`scene-${scene.id}`}>
                  {scene.title}
                </button>
                <span id={`scene-${scene.id}`} className="sr-only">{scene.description}</span>
              </Fragment>
            ))}
          </div>
        </motion.section>
      )}
    </motion.div>
  );
}
