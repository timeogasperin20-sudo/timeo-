import { VoiceConnectionState } from "../hooks/useTiloVoice";

interface VoiceOrbProps {
  status: VoiceConnectionState;
  audioLevel: number;
  isMuted: boolean;
}

export function VoiceOrb({ status, audioLevel, isMuted }: VoiceOrbProps) {
  const isActive = status === "listening" || status === "speaking";
  const isSpeaking = status === "speaking";
  const clampedLevel = isActive ? Math.min(1, Math.max(0, audioLevel)) : 0;

  const outerScale = 1 + clampedLevel * 0.22;
  const middleScale = 1 + clampedLevel * 0.14;
  const innerScale = isActive ? 1 + clampedLevel * 0.08 : 1;

  // 15 vertical acoustic bars arranged symmetrically inside the minimalist ring
  const barMultipliers = [
    0.25, 0.4, 0.6, 0.78, 0.92, 0.7, 1.0, 0.85, 1.0, 0.7, 0.92, 0.78, 0.6, 0.4,
    0.25,
  ];

  return (
    <div
      className="relative flex items-center justify-center w-36 h-36 mx-auto select-none"
      aria-hidden="true"
    >
      {/* Outer harmonic ring */}
      <div
        className="absolute inset-0 rounded-full border border-[#D8CEBA] transition-transform duration-150 ease-out"
        style={{
          transform: `scale(${outerScale})`,
          opacity: isActive ? 0.85 : 0.45,
        }}
      />

      {/* Middle harmonic ring */}
      <div
        className="absolute inset-3 rounded-full border border-[#C9BEA8] transition-transform duration-150 ease-out"
        style={{
          transform: `scale(${middleScale})`,
          opacity: isActive ? 0.9 : 0.55,
        }}
      />

      {/* Core medallion */}
      <div
        className={`relative flex items-center justify-center w-24 h-24 rounded-full border transition-colors duration-200 ${
          isSpeaking
            ? "bg-[#1E3228] border-[#1E3228] text-[#F7F3EB]"
            : isActive
              ? "bg-[#EFE9DC] border-[#1E3228]/40 text-[#1C1A17]"
              : "bg-[#F7F3EB] border-[#D8CEBA] text-[#534D44]"
        }`}
        style={{
          transform: `scale(${innerScale})`,
          transitionProperty: "transform, background-color, border-color, color",
          transitionDuration: "150ms",
        }}
      >
        <div className="flex items-center justify-center gap-[3px] h-9">
          {barMultipliers.map((mult, idx) => {
            const baseHeight = isActive ? (isMuted && !isSpeaking ? 0.16 : 0.22) : 0.14;
            const dynamicScale =
              baseHeight + clampedLevel * mult * (isSpeaking ? 0.78 : 0.62);
            const clampedBar = Math.min(1, Math.max(0.14, dynamicScale));

            return (
              <span
                key={idx}
                className={`w-[2px] h-8 rounded-full origin-center transition-transform duration-100 ${
                  isSpeaking
                    ? "bg-[#F7F3EB]"
                    : isActive
                      ? "bg-[#1E3228]"
                      : "bg-[#8A8174]"
                }`}
                style={{
                  transform: `scaleY(${clampedBar})`,
                }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
