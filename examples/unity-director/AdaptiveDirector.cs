// Bounded adaptive pressure (v1.10 mirror of shared/director.js).
// Fairness contract: multiplier stays in [0.80, 1.25], deadbanded,
// rate-capped, adjustments countable for HUD/telemetry.
// UNTESTED in-editor: structurally checked only (see README).
using System;
using UnityEngine;

public sealed class AdaptiveDirector
{
    public const float MinMul = 0.80f;
    public const float MaxMul = 1.25f;
    public const float Target = 0.55f;
    public const float Deadband = 0.07f;
    public const float Gain = 0.9f;
    public const float MaxRatePerSec = 0.012f;
    public const float EmaTauSec = 4f;

    public float Multiplier { get; private set; } = 1f;
    public float Ema { get; private set; } = Target;
    public int Adjustments { get; private set; }

    /// <summary>performance01: 0 struggling, 1 dominating.</summary>
    public float Update(float performance01, float dt)
    {
        float stepDt = Mathf.Clamp(dt, 0f, 1f);
        float alpha = 1f - Mathf.Exp(-stepDt / EmaTauSec);
        Ema += (Mathf.Clamp01(performance01) - Ema) * alpha;
        float error = Ema - Target;
        if (Mathf.Abs(error) <= Deadband) return Multiplier;
        float desired = Mathf.Clamp(1f + error * Gain, MinMul, MaxMul);
        float delta = Mathf.Clamp(desired - Multiplier,
            -MaxRatePerSec * stepDt, MaxRatePerSec * stepDt);
        if (delta != 0f)
        {
            Multiplier = Mathf.Clamp(Multiplier + delta, MinMul, MaxMul);
            Adjustments++;
        }
        return Multiplier;
    }

    public (float multiplier, float ema, int adjustments) Snapshot()
        => (Multiplier, Ema, Adjustments);
}
