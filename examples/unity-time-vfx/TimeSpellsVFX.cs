// TimeSpellsVFX — original time-spells VFX for Unity (URP/HDRP agnostic).
// Second worked example of the procedural generation pipeline: the clock
// face texture is drawn by math (roblox-vfx plugin,
// examples/generate_theme_textures.py --theme time: rings + 60/12 ticks +
// Roman numerals from stroke segments), hands are centre-pivot sprites
// rotated in code, golden sparks are ParticleSystem layers configured
// from the theme recipe. No pack assets/code are used.
//
// NOT runtime-tested in the editor yet: structurally checked only.
// First Play-mode checks are listed in README.md in this folder.
using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;

public class TimeSpellsVFX : MonoBehaviour
{
    [Header("Generated textures (white + alpha, tinted in code)")]
    public Texture2D clockFaceTexture;
    public Texture2D clockHandTexture;
    public Texture2D gearTexture;
    public Texture2D sparkTexture;
    public Texture2D glowTexture;

    [Range(0.2f, 1f)] public float quality = 0.85f;

    // Palette roles (theme recipe "time").
    static readonly Color Core = new Color(1f, 0.98f, 0.90f);
    static readonly Color Rim = new Color(1f, 0.77f, 0.25f);
    static readonly Color Deep = new Color(0.36f, 0.23f, 0.03f);
    static readonly Color Accent = new Color(1f, 0.89f, 0.59f);

    // Tick-grid timing: every beat is a multiple of one tick (125 ms).
    const float Tick = 0.125f;

    public event Action<string> OnStrike;      // "clock", "pulse", "warp"...
    public event Action<string> OnSoundCue;    // "time_tick", "time_warp"...
    public event Action<float> OnTimeScale;    // game applies local dilation
    public event Action<Vector3> OnRewindTo;   // game moves the character

    // Rewind history: position every 100 ms, keep 3 s.
    readonly List<Vector3> _snapshots = new List<Vector3>();
    float _snapTimer;
    Coroutine _clockRoutine;
    Coroutine _slowMoRoutine;
    bool _slowMoActive;

    int Scaled(int n) => Mathf.Max(1, Mathf.RoundToInt(n * quality));

    void Update()
    {
        _snapTimer += Time.deltaTime;
        if (_snapTimer >= 0.1f)
        {
            _snapTimer = 0f;
            _snapshots.Add(transform.position);
            if (_snapshots.Count > 30) _snapshots.RemoveAt(0);
        }
    }

    void OnDisable()
    {
        // Slow-mo must never leak: restore timescale on any exit path.
        if (_slowMoActive) RestoreTimeScale();
    }

    // --- Layer factories ---------------------------------------------------

    // Colour script core -> rim -> accent -> deep over particle life.
    static Gradient ColorScript()
    {
        var gradient = new Gradient();
        gradient.SetKeys(
            new[]
            {
                new GradientColorKey(Core, 0f),
                new GradientColorKey(Rim, 0.18f),
                new GradientColorKey(Accent, 0.65f),
                new GradientColorKey(Deep, 1f),
            },
            new[]
            {
                new GradientAlphaKey(0.95f, 0f),
                new GradientAlphaKey(0.7f, 0.7f),
                new GradientAlphaKey(0f, 1f),
            });
        return gradient;
    }

    // Golden spark layer: gravity like metal filings, low drag, shaped
    // size curve (0.55 -> 1 -> 0.6). Amount is the budget-ledger number.
    ParticleSystem SparkLayer(Vector3 at, Texture2D texture, int amount,
        float lifetime, float speedMin, float speedMax, float size,
        bool loop, float ratePerSecond = 0f)
    {
        var go = new GameObject("TimeSparks");
        go.transform.position = at;
        var ps = go.AddComponent<ParticleSystem>();
        var main = ps.main;
        main.loop = loop;
        main.playOnAwake = false;
        main.duration = loop ? 1f : lifetime;
        main.startLifetime = new ParticleSystem.MinMaxCurve(lifetime * 0.8f, lifetime);
        main.startSpeed = new ParticleSystem.MinMaxCurve(speedMin, speedMax);
        main.startSize = new ParticleSystem.MinMaxCurve(size * 0.8f, size * 1.2f);
        main.startRotation = new ParticleSystem.MinMaxCurve(0f, Mathf.PI * 2f);
        main.gravityModifier = 0.6f; // filings fall, sparks do not float
        main.maxParticles = Scaled(amount) + 8;
        main.simulationSpace = ParticleSystemSimulationSpace.World;

        var emission = ps.emission;
        emission.enabled = true;
        if (loop)
        {
            emission.rateOverTime = ratePerSecond * quality;
        }
        else
        {
            emission.rateOverTime = 0f;
            emission.SetBursts(new[]
            {
                new ParticleSystem.Burst(0f, (short)Scaled(amount)),
            });
        }

        var shape = ps.shape;
        shape.enabled = true;
        shape.shapeType = ParticleSystemShapeType.Sphere;
        shape.radius = 0.4f;

        var colorOverLifetime = ps.colorOverLifetime;
        colorOverLifetime.enabled = true;
        colorOverLifetime.color = ColorScript();

        var sizeOverLifetime = ps.sizeOverLifetime;
        sizeOverLifetime.enabled = true;
        var curve = new AnimationCurve(
            new Keyframe(0f, 0.55f), new Keyframe(0.25f, 1f),
            new Keyframe(1f, 0.6f));
        sizeOverLifetime.size = new ParticleSystem.MinMaxCurve(1f, curve);

        var renderer = ps.GetComponent<ParticleSystemRenderer>();
        renderer.renderMode = ParticleSystemRenderMode.Billboard;
        var material = new Material(Shader.Find("Universal Render Pipeline/Particles/Unlit")
            ?? Shader.Find("Particles/Standard Unlit"));
        material.mainTexture = texture;
        material.SetFloat("_Surface", 1f); // transparent where supported
        renderer.material = material;

        ps.Play();
        if (!loop) Destroy(go, lifetime + 0.3f);
        return ps;
    }

    // Clock dial: face sprite + two centre-pivot hand sprites. The
    // generator guarantees the hand pivot is the exact image centre, so
    // local Z rotation is the whole mechanism.
    (GameObject root, Transform hour, Transform minute, SpriteRenderer face)
        MakeClock(Vector3 at, float diameter)
    {
        var root = new GameObject("ClockDial");
        root.transform.position = at;
        SpriteRenderer Layer(Texture2D tex, Color tint, float scale, int order)
        {
            var go = new GameObject("ClockLayer");
            go.transform.SetParent(root.transform, false);
            go.transform.localScale = Vector3.one * diameter * scale;
            var sr = go.AddComponent<SpriteRenderer>();
            if (tex != null)
            {
                sr.sprite = Sprite.Create(tex,
                    new Rect(0, 0, tex.width, tex.height),
                    new Vector2(0.5f, 0.5f), tex.width);
            }
            sr.color = tint;
            sr.sortingOrder = order;
            return sr;
        }
        var face = Layer(clockFaceTexture, Rim, 1f, 0);
        var hour = Layer(clockHandTexture, Accent, 0.62f, 1);
        var minute = Layer(clockHandTexture, Core, 0.88f, 2);
        return (root, hour.transform, minute.transform, face);
    }

    void FlashLight(Vector3 at, float intensity, float range, float life)
    {
        var go = new GameObject("TimeFlashLight");
        go.transform.position = at;
        var light = go.AddComponent<Light>();
        light.type = LightType.Point;
        light.color = Rim;
        light.intensity = intensity;
        light.range = range;
        light.shadows = LightShadows.None;
        StartCoroutine(FadeLight(light, life));
    }

    IEnumerator FadeLight(Light light, float life)
    {
        float start = light.intensity;
        for (float t = 0f; t < life; t += Time.deltaTime)
        {
            light.intensity = Mathf.Lerp(start, 0f, t / life);
            yield return null;
        }
        Destroy(light.gameObject);
    }

    // --- Effects ------------------------------------------------------------

    // Pulsing clock summon with spinning hands. Live ledger 58.
    public void PlayClockSummon(float duration = 4f)
    {
        if (_clockRoutine != null) StopCoroutine(_clockRoutine);
        _clockRoutine = StartCoroutine(ClockSummon(duration));
    }

    IEnumerator ClockSummon(float duration)
    {
        OnSoundCue?.Invoke("time_summon");
        Vector3 centre = transform.position + Vector3.up * 2.2f;
        SparkLayer(centre, sparkTexture, 16, 0.35f, 2f, 4f, 0.3f, false);
        yield return new WaitForSeconds(Tick * 2f); // anticipation 250 ms

        var (dial, hour, minute, face) = MakeClock(centre, 3.2f);
        dial.transform.rotation = Quaternion.LookRotation(
            Camera.main != null ? Camera.main.transform.forward : Vector3.forward);
        FlashLight(centre, 3f, 9f, 0.45f);
        OnStrike?.Invoke("clock");
        var sparks = SparkLayer(centre, sparkTexture, 40, 1.1f, 1.5f, 3f,
            0.3f, true, ratePerSecond: 24f);

        float elapsed = 0f;
        int lastTick = -1;
        while (elapsed < duration)
        {
            elapsed += Time.deltaTime;
            // Minute hand: quantised 6-degree steps with cubic settle,
            // counter-clockwise (time running back). Smooth = fan,
            // stepped = mechanism.
            float steps = elapsed * 8f;
            float minuteAngle = Mathf.Floor(steps) * 6f
                + Mathf.Pow(steps % 1f, 3f) * 6f;
            minute.localRotation = Quaternion.Euler(0f, 0f, minuteAngle);
            hour.localRotation = Quaternion.Euler(0f, 0f, -elapsed * 14f);
            face.transform.localRotation =
                Quaternion.Euler(0f, 0f, Mathf.Sin(elapsed * 1.57f) * 2.5f);
            float pulse = 1f + Mathf.Pow(
                Mathf.Max(0f, Mathf.Sin(elapsed * Mathf.PI * 2f)), 6f) * 0.07f;
            dial.transform.localScale = Vector3.one * pulse;
            int tick = Mathf.FloorToInt(elapsed / 0.5f);
            if (tick != lastTick)
            {
                lastTick = tick;
                OnSoundCue?.Invoke("time_tick");
                sparks.Emit(Scaled(5)); // tick burst, inside live ledger
            }
            yield return null;
        }

        OnSoundCue?.Invoke("time_dismiss");
        sparks.Stop(true, ParticleSystemStopBehavior.StopEmitting);
        Destroy(sparks.gameObject, 1.4f);
        SparkLayer(centre, sparkTexture, 24, 1f, 3f, 5f, 0.3f, false);
        Destroy(dial);
    }

    // Golden-spark shockwave pulse. Peak ledger 64.
    public void PlayPulse()
    {
        StartCoroutine(Pulse());
    }

    IEnumerator Pulse()
    {
        OnSoundCue?.Invoke("time_pulse_charge");
        Vector3 at = transform.position + Vector3.up * 1f;
        SparkLayer(at, sparkTexture, 12, 0.3f, 1.5f, 2.5f, 0.3f, false);
        yield return new WaitForSeconds(Tick * 2f);
        OnSoundCue?.Invoke("time_pulse");
        SparkLayer(at, sparkTexture, 36, 0.9f, 5f, 8f, 0.35f, false);
        SparkLayer(transform.position + Vector3.up * 0.3f, glowTexture,
            18, 1.1f, 4f, 6f, 0.5f, false);
        FlashLight(at, 3.5f, 11f, 0.45f);
        OnStrike?.Invoke("pulse");
        // Shockwave ring mesh/shader pulse belongs to the scene; drive
        // its _WarpStrength-style property from this same tick beat.
    }

    // Time-warp rift: dial + counter-rotating gear + spiral sparks.
    // Peak ledger 88. Warp distortion is a fullscreen/URP renderer
    // feature or a transparent sphere with a refraction shader; this
    // script drives the visible mechanism + sparks + timing.
    public void PlayWarp(Vector3 target)
    {
        StartCoroutine(Warp(target));
    }

    IEnumerator Warp(Vector3 target)
    {
        OnSoundCue?.Invoke("time_warp_charge");
        Vector3 centre = target + Vector3.up * 1.8f;
        SparkLayer(centre, sparkTexture, 18, 0.55f, 2.5f, 4f, 0.3f, false);
        yield return new WaitForSeconds(Tick * 4f); // telegraph 500 ms

        OnSoundCue?.Invoke("time_warp");
        var (dial, hour, minute, face) = MakeClock(centre, 2.7f);
        var gear = new GameObject("WarpGear");
        gear.transform.position = centre;
        var gearRenderer = gear.AddComponent<SpriteRenderer>();
        if (gearTexture != null)
        {
            gearRenderer.sprite = Sprite.Create(gearTexture,
                new Rect(0, 0, gearTexture.width, gearTexture.height),
                new Vector2(0.5f, 0.5f), gearTexture.width);
        }
        gearRenderer.color = Deep;
        gear.transform.localScale = Vector3.one * 3.5f;

        var spiral = SparkLayer(centre, sparkTexture, 48, 0.9f, 4f, 6f,
            0.3f, true, ratePerSecond: 40f);
        SparkLayer(centre, sparkTexture, 32, 0.9f, 5f, 7f, 0.3f, false);
        SparkLayer(centre, glowTexture, 20, 1.2f, 2f, 3.5f, 0.5f, false);
        FlashLight(centre, 3.5f, 11f, 0.5f);
        OnStrike?.Invoke("warp");

        float elapsed = 0f;
        while (elapsed < 1f)
        {
            elapsed += Time.deltaTime;
            minute.localRotation = Quaternion.Euler(0f, 0f, elapsed * 540f);
            hour.localRotation = Quaternion.Euler(0f, 0f, -elapsed * 120f);
            face.transform.localRotation =
                Quaternion.Euler(0f, 0f, -elapsed * 30f);
            gear.transform.localRotation =
                Quaternion.Euler(0f, 0f, elapsed * 45f); // counter-rotates dial
            yield return null;
        }

        spiral.Stop(true, ParticleSystemStopBehavior.StopEmitting);
        Destroy(spiral.gameObject, 1.2f);
        SparkLayer(centre, sparkTexture, 18, 1.5f, 0.8f, 1.6f, 0.3f, false);
        Destroy(dial);
        Destroy(gear);
    }

    // Rewind ghost trail along recorded snapshots. Peak ledger 54.
    // The game moves the character in OnRewindTo; VFX never teleports.
    public void PlayRewind()
    {
        if (_snapshots.Count < 5) return;
        StartCoroutine(Rewind());
    }

    IEnumerator Rewind()
    {
        OnSoundCue?.Invoke("time_rewind");
        var history = new List<Vector3>(_snapshots);
        Vector3 destination = history[0];
        int ghosts = Mathf.Min(history.Count, 15);
        for (int i = 0; i < ghosts; i++)
        {
            Vector3 pos = history[history.Count - 1 - i * 2];
            var ghost = GameObject.CreatePrimitive(PrimitiveType.Capsule);
            Destroy(ghost.GetComponent<Collider>());
            ghost.transform.position = pos + Vector3.up * 0.9f;
            ghost.transform.localScale = new Vector3(0.7f, 0.9f, 0.7f);
            var renderer = ghost.GetComponent<MeshRenderer>();
            var material = new Material(Shader.Find(
                "Universal Render Pipeline/Unlit") ?? Shader.Find("Unlit/Color"));
            material.color = new Color(Rim.r, Rim.g, Rim.b, 0.45f);
            renderer.material = material;
            Destroy(ghost, 0.55f);
            SparkLayer(pos + Vector3.up, sparkTexture, 2, 0.6f, 1f, 2f,
                0.3f, false);
            yield return new WaitForSeconds(0.05f);
        }
        SparkLayer(destination + Vector3.up, sparkTexture, 24, 0.9f,
            3.5f, 5.5f, 0.3f, false);
        FlashLight(destination + Vector3.up, 3f, 9f, 0.4f);
        OnRewindTo?.Invoke(destination);
        OnStrike?.Invoke("rewind");
    }

    // Slow-mo field. Uses Time.timeScale only when the game opts in via
    // OnTimeScale handling; default here scales global time AND
    // fixedDeltaTime together, and always restores (OnDisable too).
    public void PlaySlowMo(float duration = 2.5f, float scale = 0.35f)
    {
        if (_slowMoRoutine != null) StopCoroutine(_slowMoRoutine);
        _slowMoRoutine = StartCoroutine(SlowMo(duration, Mathf.Clamp(scale, 0.1f, 0.9f)));
    }

    IEnumerator SlowMo(float duration, float scale)
    {
        OnSoundCue?.Invoke("time_slowmo_in");
        _slowMoActive = true;
        Time.timeScale = scale;
        Time.fixedDeltaTime = 0.02f * scale;
        OnTimeScale?.Invoke(scale);

        var drift = SparkLayer(transform.position + Vector3.up * 1.2f,
            sparkTexture, 36, 1.6f, 0.5f, 1f, 0.3f, true,
            ratePerSecond: 18f);
        var driftMain = drift.main;
        driftMain.gravityModifier = 0.05f; // sparks hang in the field

        float elapsed = 0f;
        float nextTick = 0.5f / scale; // stretched tick = dilation proof
        while (elapsed < duration)
        {
            elapsed += Time.unscaledDeltaTime;
            if (elapsed >= nextTick)
            {
                nextTick += 0.5f / scale;
                OnSoundCue?.Invoke("time_tick_slow");
            }
            yield return null;
        }

        drift.Stop(true, ParticleSystemStopBehavior.StopEmitting);
        Destroy(drift.gameObject, 1.8f);
        RestoreTimeScale();
        OnSoundCue?.Invoke("time_slowmo_out");
        SparkLayer(transform.position + Vector3.up, sparkTexture, 20,
            0.8f, 4f, 6f, 0.3f, false); // time snaps back
    }

    void RestoreTimeScale()
    {
        _slowMoActive = false;
        Time.timeScale = 1f;
        Time.fixedDeltaTime = 0.02f;
        OnTimeScale?.Invoke(1f);
    }
}
