#include "RigDsp.h"
#include <cmath>

namespace ModularSoundTech
{
namespace
{
constexpr double twoPi = juce::MathConstants<double>::twoPi;
constexpr int kChunk = 32;

inline float dbToGain (float db) noexcept { return std::pow (10.0f, db * 0.05f); }
inline float clampHz (double f, double rate) noexcept { return (float) juce::jlimit (10.0, rate * 0.45, f); }

float tempoSeconds (double bpm, float v)
{
    static const float divisions[] = { 2.0f, 1.0f, 0.75f, 0.5f, 0.375f, 0.25f };
    const int idx = juce::jlimit (0, 5, (int) (v * 5.99f));
    return (float) (60.0 / juce::jmax (40.0, bpm)) * divisions[idx];
}

inline float rawShape (float s, int curve) noexcept
{
    switch (curve)
    {
        case 1:  return s >= 0.0f ? 1.0f - std::exp (-s) : -(1.0f - std::exp (1.6f * s)) * 0.62f; // asymmetric (germanium-like)
        case 2:  return s / std::pow (1.0f + std::pow (std::abs (s), 5.0f), 0.2f);                // hard knee (silicon diodes / fuzz)
        case 3:  return s / std::sqrt (1.0f + s * s);                                             // pentode
        default: return std::tanh (s);                                                            // triode / soft clip
    }
}
} // namespace

//==============================================================================
void Biquad::set (double nb0, double nb1, double nb2, double na0, double na1, double na2) noexcept
{
    const double inv = 1.0 / na0;
    b0 = (float) (nb0 * inv); b1 = (float) (nb1 * inv); b2 = (float) (nb2 * inv);
    a1 = (float) (na1 * inv); a2 = (float) (na2 * inv);
}

void Biquad::lowShelf (double sr, double f, double q, double db) noexcept
{
    const double A = std::pow (10.0, db / 40.0), w = twoPi * clampHz (f, sr) / sr, c = std::cos (w), al = std::sin (w) / (2.0 * q);
    const double s = 2.0 * std::sqrt (A) * al;
    set (A * ((A + 1) - (A - 1) * c + s), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - s),
         (A + 1) + (A - 1) * c + s, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - s);
}

void Biquad::highShelf (double sr, double f, double q, double db) noexcept
{
    const double A = std::pow (10.0, db / 40.0), w = twoPi * clampHz (f, sr) / sr, c = std::cos (w), al = std::sin (w) / (2.0 * q);
    const double s = 2.0 * std::sqrt (A) * al;
    set (A * ((A + 1) + (A - 1) * c + s), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - s),
         (A + 1) - (A - 1) * c + s, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - s);
}

void Biquad::peak (double sr, double f, double q, double db) noexcept
{
    const double A = std::pow (10.0, db / 40.0), w = twoPi * clampHz (f, sr) / sr, c = std::cos (w), al = std::sin (w) / (2.0 * q);
    set (1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A);
}

void Biquad::lowPass (double sr, double f, double q) noexcept
{
    const double w = twoPi * clampHz (f, sr) / sr, c = std::cos (w), al = std::sin (w) / (2.0 * q);
    set ((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al);
}

void Biquad::highPass (double sr, double f, double q) noexcept
{
    const double w = twoPi * clampHz (f, sr) / sr, c = std::cos (w), al = std::sin (w) / (2.0 * q);
    set ((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al);
}

void Biquad::bandPass (double sr, double f, double q) noexcept
{
    const double w = twoPi * clampHz (f, sr) / sr, c = std::cos (w), al = std::sin (w) / (2.0 * q);
    set (al, 0, -al, 1 + al, -2 * c, 1 - al);
}

//==============================================================================
static void configureTube (Voice& v, float gain, float b, float m, float t, float plate, int curve)
{
    // PLATE VOLT: low plate voltage = less headroom, more sag (supply droop) and a colder, more asymmetric bias.
    plate = juce::jlimit (0.0f, 1.0f, plate);
    v.shaper = true;
    v.driveDb = -6.0f + gain * 36.0f;
    v.headroom = 0.35f + plate;
    v.sag = (1.0f - plate) * 0.7f;
    v.bias = 0.05f + (1.0f - plate) * 0.3f;
    v.curve = curve;
    v.shaperOut = 0.8f / v.headroom;
    v.preHpHz = 30.0f;
    v.bassHz = 100.0f;  v.bassDb = (b - 0.5f) * 24.0f;
    v.midHz = 700.0f;   v.midDb = (m - 0.5f) * 20.0f; v.midQ = 0.7f;
    v.trebHz = 3200.0f; v.trebDb = (t - 0.5f) * 24.0f;
}

Voice deriveVoice (const SlotDesc& d, const UnitParams& p, const float* kv, double bpm)
{
    Voice v;
    v.wetMix = p.mix;
    v.wetLevel = 0.45f + p.level * 0.9f;
    const float P = p.primary, T = p.tone;
    const int M = juce::jlimit (0, 2, p.mode);

    if (d.isCustom)
    {
        float drive = 0, plateSum = 0, biasV = -1.0f, bassV = 0.5f, midV = 0.5f, trebV = 0.5f, toneV = 0.5f, levelDb = 0, mixV = 1;
        int nGain = 0, nPlate = 0;
        bool hasTone = false, hasMix = false, fuzzish = false;

        for (int i = 0; i < d.numKnobs; ++i)
        {
            const auto& k = d.knobs[(size_t) i];
            const float val = kv[i];
            switch (k.role)
            {
                case Role::gain:   drive += val; ++nGain; fuzzish = fuzzish || k.arch == Arch::fuzz; break;
                case Role::plate:  plateSum += val; ++nPlate; break;
                case Role::bias:   biasV = val; break;
                case Role::bass:   bassV = val; break;
                case Role::mid:    midV = val; break;
                case Role::treble: trebV = val; break;
                case Role::tone:   toneV = val; hasTone = true; break;
                case Role::level:  levelDb += -24.0f + val * 30.0f; break;
                case Role::mix:    mixV *= val; hasMix = true; break;
                case Role::time:
                    v.delay = true;
                    v.delayMs = k.sync ? tempoSeconds (bpm, val) * 1000.0f : 60.0f + val * 840.0f;
                    v.delayFb = 0.15f + k.depth * 0.55f;
                    v.delayWet = 0.25f + k.depth * 0.38f;
                    break;
                case Role::rate:
                {
                    static const float mult[] = { 0.5f, 1.0f, 2.0f, 4.0f };
                    v.trem = true;
                    v.tremHz = k.sync ? (float) (bpm / 60.0) * mult[juce::jlimit (0, 3, (int) (val * 3.99f))] : 0.5f + val * 11.5f;
                    v.tremDepth = k.depth * 0.9f;
                    v.tremWave = k.waveform;
                    break;
                }
                case Role::comp:
                    v.comp = true;
                    v.compThrDb = -6.0f - val * 36.0f;
                    v.compRatio = 3.0f + k.depth * 7.0f;
                    v.compMakeupDb = -v.compThrDb * (1.0f - 1.0f / v.compRatio) * 0.5f;
                    break;
                case Role::filter:
                    if (v.numPeaks < 3)
                    {
                        v.peakHz[v.numPeaks] = 320.0f + val * 3800.0f;
                        v.peakDb[v.numPeaks] = (val - 0.45f) * 12.0f;
                        ++v.numPeaks;
                    }
                    break;
                case Role::none: break;
            }
        }

        int curve = fuzzish ? 2 : 0;
        float clipTrimDb = 0;
        for (int i = 0; i < d.numSwitches; ++i)
        {
            const auto& s = d.switches[(size_t) i];
            if (s.isClip)
            {
                curve = s.index == 0 ? (fuzzish ? 2 : 0) : s.index == 1 ? 1 : 3;
                if (s.index == 2) clipTrimDb = -12.0f;
            }
            else if (s.index == 1) v.voiceHighDb += 4.0f;
            else if (s.index == 2) v.voiceLowDb += 4.0f;
        }

        if (isNonlinear (d))
        {
            const float gain = nGain > 0 ? juce::jlimit (0.0f, 1.6f, drive) : 0.33f;
            configureTube (v, gain, bassV, midV, trebV, nPlate > 0 ? plateSum / (float) nPlate : 0.6f, curve);
            v.driveDb += clipTrimDb;
            if (biasV >= 0.0f)
            {
                // TRIM (BIAS): 0 = hot/centred (symmetric, even-harmonic free), 1 = cold (asymmetric, gritty, quieter).
                v.bias = biasV * 0.55f;
                v.driveDb += (0.5f - biasV) * 6.0f;
            }
        }
        else
        {
            v.bassDb = (bassV - 0.5f) * 24.0f; v.bassHz = 100.0f;
            v.midDb = (midV - 0.5f) * 20.0f;   v.midHz = 700.0f;
            v.trebDb = (trebV - 0.5f) * 24.0f; v.trebHz = 3200.0f;
        }

        if (hasTone) v.lpHz = 1000.0f * std::pow (16.0f, toneV);
        if (hasMix)  v.wetMix *= mixV;
        v.outDb = levelDb;
        return v;
    }

    switch (d.arch)
    {
        case Arch::pickup:
        {
            static const float peakHz[] = { 3800.0f, 2600.0f, 2200.0f, 1800.0f };
            static const float posMul[] = { 0.8f, 1.0f, 1.2f };
            v.preHpHz = 60.0f + (float) M * 30.0f;
            v.midHz = peakHz[juce::jlimit (0, 3, d.flavour)] * posMul[M];
            v.midQ = 0.7f + T * 3.0f;
            v.midDb = 2.0f + T * 8.0f;
            v.lpHz = 5000.0f + P * 9000.0f;
            break;
        }
        case Arch::eq:
        {
            static const float midHz[] = { 400.0f, 800.0f, 1600.0f };
            v.bassDb = (P - 0.5f) * 24.0f; v.bassHz = 120.0f;
            v.midDb = (T - 0.5f) * 24.0f;  v.midHz = midHz[M]; v.midQ = 0.9f;
            break;
        }
        case Arch::compressor:
        {
            static const float ratios[] = { 4.0f, 20.0f, 2.5f };
            v.comp = true;
            v.compThrDb = -8.0f - P * 34.0f;
            v.compRatio = ratios[M];
            v.compAtkMs = 1.0f + (1.0f - T) * 30.0f;
            v.compRelMs = 150.0f;
            v.compMakeupDb = -v.compThrDb * (1.0f - 1.0f / v.compRatio) * 0.5f;
            break;
        }
        case Arch::gate:
            v.gate = true;
            v.gateThrDb = -80.0f + P * 55.0f;
            v.lpHz = M == 2 ? 6000.0f : 0.0f;
            break;
        case Arch::drive:
        case Arch::fuzz:
        {
            const bool fuzz = d.arch == Arch::fuzz;
            static const int modeCurve[] = { 0, 1, 2 };
            v.shaper = true;
            v.curve = fuzz ? (M == 1 ? 1 : 2) : modeCurve[M];
            if (fuzz)
            {
                v.preHpHz = 40.0f; v.driveDb = 18.0f + P * 44.0f; v.bias = 0.08f * (float) M;
                v.lpHz = 600.0f * std::pow (13.0f, T);
            }
            else if (d.flavour == 0) // TS-style mid hump
            {
                v.preHpHz = 160.0f; v.preMidHz = 720.0f; v.preMidDb = 6.0f; v.preMidQ = 0.8f;
                v.driveDb = 6.0f + P * 38.0f; v.lpHz = 800.0f * std::pow (12.0f, T);
            }
            else if (d.flavour == 1) // hard-clip distortion
            {
                v.preHpHz = 80.0f; v.driveDb = 10.0f + P * 44.0f; v.midHz = 800.0f; v.midDb = -4.0f;
                v.lpHz = 1200.0f * std::pow (8.0f, T); if (M == 0) v.curve = 2;
            }
            else
            {
                v.preHpHz = 100.0f; v.preMidHz = 1000.0f; v.preMidDb = 3.0f;
                v.driveDb = 4.0f + P * 40.0f; v.lpHz = 1000.0f * std::pow (10.0f, T);
            }
            v.shaperOut = 0.6f;
            break;
        }
        case Arch::amp:
        {
            configureTube (v, P * (d.flavour == 0 ? 0.75f : 1.15f) + (M == 2 ? 0.17f : 0.0f), 0.5f, 0.5f, 0.5f, 0.55f, 0);
            v.preHpHz = 90.0f;
            v.trebHz = 3500.0f; v.trebDb = (T - 0.5f) * 16.0f;
            v.power = true;
            switch (d.flavour)
            {
                case 0:  v.midHz = 500.0f; v.midDb = -4.0f; v.voiceHighDb = 3.0f; break; // blackface
                case 1:  v.midHz = 2200.0f; v.midDb = 4.0f; v.midQ = 1.0f; break;      // AC chime
                case 3:  v.midHz = 750.0f; v.midDb = -6.0f; v.voiceLowDb = 4.0f; break; // modern high-gain
                case 4:  v.voiceLowDb = 6.0f; v.lpHz = 4000.0f; break;                 // bass amp
                default: v.midHz = 800.0f; v.midDb = 4.0f; v.midQ = 0.9f; break;      // British
            }
            if (M == 1 && v.lpHz == 0.0f) v.lpHz = 6500.0f;
            break;
        }
        case Arch::tube:
        {
            static const int valveCurve[] = { 0, 0, 3 };
            const float warmth = (T - 0.5f) * 0.6f;
            configureTube (v, P * (M == 1 ? 0.6f : 1.0f), 0.5f + warmth, 0.5f, 0.5f - warmth, 0.6f, valveCurve[M]);
            break;
        }
        case Arch::misc:
            v.shaper = true; v.curve = 0; v.headroom = 1.0f; v.shaperOut = 0.9f;
            switch (d.flavour)
            {
                case 1:  v.driveDb = P * 12.0f; v.voiceLowDb = 2.0f; v.lpHz = 15000.0f; break;                          // input transformer
                case 2:  v.driveDb = 6.0f + P * 18.0f; v.sag = 0.8f; v.headroom = 0.5f; v.shaperOut = 1.4f; break;       // power sag
                case 3:  v.driveDb = 0.0f; v.lpHz = 2000.0f * std::pow (8.0f, T); break;                                // capacitor mod
                case 4:  v.driveDb = 0.0f; v.headroom = 4.0f; v.shaperOut = 0.25f * 4.0f; v.special = 7; v.spA = P * 0.02f; break; // ground hum
                case 5:  v.driveDb = 0.0f; v.headroom = 4.0f; v.shaperOut = 0.25f * 4.0f; v.voiceHighDb = (T - 0.5f) * 6.0f; break; // matrix
                default: v.driveDb = P * 18.0f; break;
            }
            break;
        case Arch::modulation:
            v.special = 1 + M;
            v.spA = 0.1f + P * P * 8.0f;
            v.spB = T;
            break;
        case Arch::tremolo:
            v.trem = true; v.tremHz = 0.5f + P * 11.5f; v.tremDepth = T; v.tremWave = M;
            break;
        case Arch::delay:
            v.delay = true; v.delayWetOnly = true;
            v.delayMs = 40.0f + P * 1100.0f; v.delayFb = T * 0.85f; v.delayTape = M == 1; v.pingPong = M == 2;
            break;
        case Arch::reverb:
            v.special = 4; v.spA = P; v.spB = 1.0f - T; v.spC = M == 0 ? 0.6f : M == 1 ? 0.85f : 1.0f;
            break;
        case Arch::filter:
            v.special = 5; v.spA = P; v.spB = (float) M; v.spC = 200.0f * std::pow (20.0f, T);
            break;
        case Arch::pitch:
            v.special = 6; v.spA = P; v.spB = T;
            break;
        case Arch::vocal:
            v.comp = true; v.compThrDb = -18.0f - P * 12.0f; v.compRatio = 3.0f; v.compMakeupDb = 5.0f;
            v.trebHz = 3000.0f; v.trebDb = (T - 0.5f) * 12.0f; v.preHpHz = 70.0f + 40.0f * (float) M;
            break;
        case Arch::cabinet:
        case Arch::none:
            break;
    }
    return v;
}

//==============================================================================
juce::AudioBuffer<float> makeCabinetIR (int flavour, int mic)
{
    constexpr double irRate = 48000.0;
    constexpr int len = 2048;
    flavour = juce::jlimit (0, 3, flavour);
    mic = juce::jlimit (0, 2, mic);

    // Analytic guitar-cab model applied to a Dirac (+ short diffuse room tail) in the time domain:
    //   2nd-order HPF ~80 Hz, low cone resonance, 400 Hz box scoop, broad presence peak ~3 kHz,
    //   4th-order (24 dB/oct) Butterworth roll-off above ~6 kHz plus a cone-breakup notch, ~50 ms room tail.
    static const float hpHz[]   = { 80.0f, 85.0f, 95.0f, 70.0f };
    static const float resHz[]  = { 110.0f, 120.0f, 140.0f, 90.0f };
    static const float presHz[] = { 3000.0f, 2800.0f, 3300.0f, 2500.0f };
    static const float lpHz[]   = { 6000.0f, 5500.0f, 6500.0f, 4500.0f };
    static const float micPresDb[] = { 6.0f, 4.0f, 1.5f };   // on-axis cap .. off-axis edge
    static const float micLpMul[]  = { 1.0f, 0.85f, 0.7f };
    static const float micTail[]   = { 0.02f, 0.035f, 0.06f }; // close .. room-ish

    juce::AudioBuffer<float> ir (1, len);
    auto* x = ir.getWritePointer (0);
    juce::Random rng (1234 + flavour * 7 + mic);
    const double tailTau = 0.0115 * irRate; // exp(-t/tau): -60 dB at ~80 ms, ~-38 dB at 50 ms
    const int preDelay = 24;                // first reflection ~0.5 ms after the direct sound
    for (int n = 0; n < len; ++n)
    {
        const double tail = n >= preDelay ? std::exp (-(double) (n - preDelay) / tailTau) : 0.0;
        x[n] = (n == 0 ? 1.0f : 0.0f) + (rng.nextFloat() * 2.0f - 1.0f) * micTail[mic] * (float) tail;
    }

    const double lp = lpHz[flavour] * micLpMul[mic];
    Biquad stages[8];
    stages[0].highPass (irRate, hpHz[flavour], 0.7071);
    stages[1].peak (irRate, resHz[flavour], 1.4, 5.0);
    stages[2].peak (irRate, 400.0, 0.8, flavour == 2 ? -2.5 : -5.0);
    stages[3].peak (irRate, presHz[flavour], 0.9, micPresDb[mic]);
    stages[4].lowPass (irRate, lp, 0.5412);   // 4th-order Butterworth = Q 0.5412 + Q 1.3066
    stages[5].lowPass (irRate, lp, 1.3066);
    stages[6].lowPass (irRate, lp * 1.6, 0.7071); // extra steepening well above the corner
    stages[7].peak (irRate, 7500.0, 2.0, -8.0);
    for (int n = 0; n < len; ++n)
    {
        float s = x[n];
        for (auto& b : stages)
            s = b.process (s, 0);
        x[n] = s;
    }
    // Fade the last 10 % so the truncated IR has no edge click.
    for (int n = len - len / 10; n < len; ++n)
        x[n] *= (float) (0.5 * (1.0 + std::cos (juce::MathConstants<double>::pi * (n - (len - len / 10)) / (len / 10))));

    // Loudness-match the IR: average magnitude across the guitar midrange = 0 dB, so engaging the cab changes
    // the tone, not the level (load with Normalise::no; JUCE's own normalisation lands around -18 dB).
    double powerSum = 0.0;
    constexpr int numProbes = 16; // log-spaced 150 Hz .. 3 kHz
    for (int k = 0; k < numProbes; ++k)
    {
        const double f = 150.0 * std::pow (20.0, k / (double) (numProbes - 1));
        double re = 0.0, im = 0.0;
        for (int n = 0; n < len; ++n)
        {
            const double w = twoPi * f * n / irRate;
            re += x[n] * std::cos (w);
            im -= x[n] * std::sin (w);
        }
        powerSum += re * re + im * im;
    }
    const double avgMag = std::sqrt (powerSum / numProbes);
    if (avgMag > 1.0e-9)
        ir.applyGain ((float) (1.0 / avgMag));
    return ir;
}

//==============================================================================
void UnitProcessor::prepare (double sampleRate, int maximumBlock)
{
    sr = sampleRate;
    maxBlock = juce::jmax (1, maximumBlock);
    using OS = juce::dsp::Oversampling<float>;
    os2 = std::make_unique<OS> (2, 1, OS::filterHalfBandFIREquiripple, true, true);
    os4 = std::make_unique<OS> (2, 2, OS::filterHalfBandFIREquiripple, true, true);
    os2->initProcessing ((size_t) kChunk);
    os4->initProcessing ((size_t) kChunk);

    cabinet.prepare ({ sr, (juce::uint32) maxBlock, 2 });
    wet.setSize (2, maxBlock);
    chunkL.assign ((size_t) kChunk * 4 + 8, 0.0f);
    chunkR.assign ((size_t) kChunk * 4 + 8, 0.0f);

    const auto delayLen = (size_t) std::ceil (sr * 4.0 * 1.25) + 8;
    const auto modLen = (size_t) std::ceil (sr * 4.0 * 0.05) + 8;
    for (int c = 0; c < 2; ++c)
    {
        delayBuf[c].assign (delayLen, 0.0f);
        modBuf[c].assign (modLen, 0.0f);
    }
    reverb.setSampleRate (sr);

    for (auto* s : { &sPrimary, &sTone, &sLevel, &sMix })
        s->reset (sr, 0.015);
    sEngaged.reset (sr, 0.010);
    for (auto& s : sKnob)
        s.reset (sr, 0.015);
    loadedCabKey = -1;
    reset();
}

void UnitProcessor::reset()
{
    for (auto* b : { &preHp, &preMid, &bass, &mid, &treb, &peaks[0], &peaks[1], &peaks[2], &voiceLow, &voiceHigh, &lp, &dc, &wah, &octLp, &cabLow, &cabHigh })
        b->reset();
    if (os2) os2->reset();
    if (os4) os4->reset();
    cabinet.reset();
    reverb.reset();
    for (int c = 0; c < 2; ++c)
    {
        std::fill (delayBuf[c].begin(), delayBuf[c].end(), 0.0f);
        std::fill (modBuf[c].begin(), modBuf[c].end(), 0.0f);
        sagEnv[c] = flangerFb[c] = delayLpState[c] = 0.0f;
    }
    delayWrite = modWrite = 0;
    compEnvDb = -120.0f; gateEnv = 0; gateGain = 1; wahEnv = octEnv = 0;
    tremPhase = modPhase = wowPhase = humPhase = 0;
    octFlip = false; octPrev = 0;
    filtersValid = false;
    primed = false;
}

int UnitProcessor::latencyFor (const SlotDesc& d, int osStages) const
{
    if (! isNonlinear (d) || os2 == nullptr)
        return 0;
    return (int) std::lround ((osStages >= 2 ? os4 : os2)->getLatencyInSamples());
}

float UnitProcessor::lfo (float& phase, float hz, int wave, double rate) noexcept
{
    phase += (float) (hz / rate);
    phase -= std::floor (phase);
    switch (wave)
    {
        case 1:  return 4.0f * std::abs (phase - 0.5f) - 1.0f;
        case 2:  return phase < 0.5f ? 1.0f : -1.0f;
        default: return (float) std::sin (twoPi * phase);
    }
}

float UnitProcessor::shape (float x, int curve, float bias) const noexcept
{
    return rawShape (x + bias, curve) - rawShape (bias, curve);
}

void UnitProcessor::updateFilters (const Voice& v, double rate)
{
    auto differs = [this, &v, rate]
    {
        if (! filtersValid || rate != lastRate) return true;
        const auto& o = lastVoice;
        const float a[] = { v.preHpHz, v.preMidHz, v.preMidDb, v.preMidQ, v.bassHz, v.bassDb, v.midHz, v.midDb, v.midQ, v.trebHz, v.trebDb,
                            v.peakHz[0], v.peakDb[0], v.peakHz[1], v.peakDb[1], v.peakHz[2], v.peakDb[2], v.voiceLowDb, v.voiceHighDb, v.lpHz };
        const float b[] = { o.preHpHz, o.preMidHz, o.preMidDb, o.preMidQ, o.bassHz, o.bassDb, o.midHz, o.midDb, o.midQ, o.trebHz, o.trebDb,
                            o.peakHz[0], o.peakDb[0], o.peakHz[1], o.peakDb[1], o.peakHz[2], o.peakDb[2], o.voiceLowDb, o.voiceHighDb, o.lpHz };
        for (size_t i = 0; i < std::size (a); ++i)
            if (std::abs (a[i] - b[i]) > 1.0e-4f)
                return true;
        return v.numPeaks != o.numPeaks;
    };

    if (! differs())
        return;

    if (v.preHpHz > 0) preHp.highPass (rate, v.preHpHz, 0.707); else preHp.setIdentity();
    preMid.peak (rate, v.preMidHz, v.preMidQ, v.preMidDb);
    bass.lowShelf (rate, v.bassHz, 0.707, v.bassDb);
    mid.peak (rate, v.midHz, v.midQ, v.midDb);
    treb.highShelf (rate, v.trebHz, 0.707, v.trebDb);
    for (int i = 0; i < 3; ++i)
        if (i < v.numPeaks) peaks[i].peak (rate, v.peakHz[i], 1.4, v.peakDb[i]); else peaks[i].setIdentity();
    voiceLow.lowShelf (rate, 150.0, 0.707, v.voiceLowDb);
    voiceHigh.highShelf (rate, 3000.0, 0.707, v.voiceHighDb);
    if (v.lpHz > 0) lp.lowPass (rate, v.lpHz, 0.707); else lp.setIdentity();
    dc.highPass (rate, 12.0, 0.707);
    octLp.lowPass (rate, 600.0, 0.707);

    lastVoice = v;
    lastRate = rate;
    filtersValid = true;
}

void UnitProcessor::runChunk (float* l, float* r, int n, double rate, const Voice& v, float g0, float g1)
{
    updateFilters (v, rate);
    float* io[2] = { l, r };
    float* w[2] = { chunkL.data(), chunkR.data() };

    const float pre = dbToGain (v.driveDb), out = dbToGain (v.outDb), makeup = dbToGain (v.compMakeupDb);
    const float atk = std::exp (-1.0f / (float) (juce::jmax (0.1f, v.compAtkMs) * 0.001 * rate));
    const float rel = std::exp (-1.0f / (float) (juce::jmax (1.0f, v.compRelMs) * 0.001 * rate));
    const float sagCoef = 1.0f - std::exp (-1.0f / (float) (0.030 * rate));
    const float envCoef = 1.0f - std::exp (-1.0f / (float) (0.010 * rate));
    const float gateRel = std::exp (-1.0f / (float) (0.080 * rate));
    const float gainStep = 1.0f - std::exp (-1.0f / (float) (0.004 * rate));
    const float offset = v.shaper ? rawShape (v.bias, v.curve) : 0.0f;
    const auto delayLen = (int) delayBuf[0].size();
    const auto modLen = (int) modBuf[0].size();
    const float delaySamples = juce::jlimit (1.0f, (float) delayLen - 4.0f, v.delayMs * 0.001f * (float) rate);
    const float tapeLp = 1.0f - std::exp (-(float) (twoPi * 2500.0 / rate));

    for (int i = 0; i < n; ++i)
    {
        float x[2] = { io[0][i], io[1][i] };

        if (v.gate)
        {
            const float lev = juce::jmax (std::abs (x[0]), std::abs (x[1]));
            gateEnv = lev > gateEnv ? lev : gateEnv * gateRel;
            const float target = juce::Decibels::gainToDecibels (gateEnv, -120.0f) > v.gateThrDb ? 1.0f : 0.0f;
            gateGain += (target - gateGain) * gainStep;
            x[0] *= gateGain; x[1] *= gateGain;
        }

        if (v.comp)
        {
            const float levDb = juce::Decibels::gainToDecibels (juce::jmax (std::abs (x[0]), std::abs (x[1])), -120.0f);
            compEnvDb = levDb > compEnvDb ? atk * compEnvDb + (1.0f - atk) * levDb : rel * compEnvDb + (1.0f - rel) * levDb;
            const float over = compEnvDb - v.compThrDb;
            const float g = dbToGain (over > 0 ? -over * (1.0f - 1.0f / v.compRatio) : 0.0f) * makeup;
            x[0] *= g; x[1] *= g;
        }

        for (int c = 0; c < 2; ++c)
        {
            float s = preMid.process (preHp.process (x[c], c), c);
            if (v.shaper)
            {
                s *= pre;
                sagEnv[c] += (std::abs (s) - sagEnv[c]) * sagCoef;
                const float H = v.headroom * (1.0f - v.sag * juce::jmin (sagEnv[c], 1.5f) / 1.5f * 0.5f);
                s = H * (rawShape (s / H + v.bias, v.curve) - offset) * v.shaperOut;
                if (v.power)
                    s = std::tanh (s * 1.5f) * 0.9f;
            }
            s = treb.process (mid.process (bass.process (s, c), c), c);
            s = peaks[2].process (peaks[1].process (peaks[0].process (s, c), c), c);
            s = lp.process (voiceHigh.process (voiceLow.process (s, c), c), c);
            x[c] = s;
        }

        switch (v.special)
        {
            case 1: case 2: case 3: // chorus / vibrato / flanger
            {
                const float m0 = 0.5f + 0.5f * lfo (modPhase, v.spA, 0, rate);
                float ph1 = modPhase + 0.25f; ph1 -= std::floor (ph1);
                const float m1 = 0.5f + 0.5f * (float) std::sin (twoPi * ph1);
                const float mods[2] = { m0, m1 };
                for (int c = 0; c < 2; ++c)
                {
                    const float ms = v.special == 1 ? 7.0f + v.spB * 5.0f * mods[c]
                                   : v.special == 2 ? 3.0f + v.spB * 3.0f * mods[c]
                                                    : 0.6f + v.spB * 3.0f * mods[c];
                    const float ds = juce::jlimit (1.0f, (float) modLen - 3.0f, ms * 0.001f * (float) rate);
                    float rp = (float) modWrite - ds; if (rp < 0) rp += (float) modLen;
                    const int i0 = (int) rp; const float fr = rp - (float) i0;
                    const float rd = modBuf[c][(size_t) i0] + fr * (modBuf[c][(size_t) ((i0 + 1) % modLen)] - modBuf[c][(size_t) i0]);
                    modBuf[c][(size_t) modWrite] = x[c] + (v.special == 3 ? flangerFb[c] * 0.55f : 0.0f);
                    flangerFb[c] = rd;
                    x[c] = v.special == 2 ? rd : 0.5f * (x[c] + rd) * 1.4f;
                }
                modWrite = (modWrite + 1) % modLen;
                break;
            }
            case 5: // envelope auto-wah
            {
                wahEnv += (juce::jmax (std::abs (x[0]), std::abs (x[1])) - wahEnv) * envCoef;
                if ((i & 7) == 0)
                {
                    const double fc = v.spC * (1.0 + v.spA * 8.0 * juce::jmin (1.0f, wahEnv * 4.0f));
                    if (v.spB < 0.5f) wah.lowPass (rate, fc, 4.0);
                    else if (v.spB < 1.5f) wah.bandPass (rate, fc, 4.0);
                    else wah.highPass (rate, fc, 2.0);
                }
                x[0] = wah.process (x[0], 0) * 1.5f; x[1] = wah.process (x[1], 1) * 1.5f;
                break;
            }
            case 6: // analogue octaver: full-wave up-octave + flip-flop down-octave
            {
                const float mono = 0.5f * (x[0] + x[1]);
                octEnv += (std::abs (mono) - octEnv) * envCoef;
                const float f = octLp.process (mono, 0);
                if (octPrev <= 0.0f && f > 0.0f) octFlip = ! octFlip;
                octPrev = f;
                const float down = octLp.process ((octFlip ? 1.0f : -1.0f) * octEnv * 1.6f, 1);
                for (int c = 0; c < 2; ++c)
                    x[c] = dc.process (x[c] * 0.5f + std::abs (x[c]) * v.spA * 1.2f + down * v.spB, c);
                break;
            }
            case 7: // mains hum injection (ground-loop simulator)
            {
                humPhase += (float) (60.0 / rate); humPhase -= std::floor (humPhase);
                const float h = v.spA * (float) (std::sin (twoPi * humPhase) + 0.5 * std::sin (twoPi * 3.0 * humPhase));
                x[0] += h; x[1] += h;
                break;
            }
            default: break;
        }

        if (v.trem)
        {
            const float g = 1.0f - v.tremDepth * (0.5f + 0.5f * lfo (tremPhase, v.tremHz, v.tremWave, rate));
            x[0] *= g; x[1] *= g;
        }

        if (v.delay)
        {
            float ds = delaySamples;
            if (v.delayTape)
                ds = juce::jlimit (1.0f, (float) delayLen - 4.0f, ds * (1.0f + 0.003f * lfo (wowPhase, 0.4f, 0, rate)));
            float rp = (float) delayWrite - ds; if (rp < 0) rp += (float) delayLen;
            const int i0 = (int) rp; const float fr = rp - (float) i0; const int i1 = (i0 + 1) % delayLen;
            float d[2];
            for (int c = 0; c < 2; ++c)
            {
                d[c] = delayBuf[c][(size_t) i0] + fr * (delayBuf[c][(size_t) i1] - delayBuf[c][(size_t) i0]);
                if (v.delayTape)
                    d[c] = delayLpState[c] += (d[c] - delayLpState[c]) * tapeLp;
            }
            delayBuf[0][(size_t) delayWrite] = x[0] + (v.pingPong ? d[1] : d[0]) * v.delayFb;
            delayBuf[1][(size_t) delayWrite] = (v.pingPong ? 0.0f : x[1]) + (v.pingPong ? d[0] : d[1]) * v.delayFb;
            delayWrite = (delayWrite + 1) % delayLen;
            for (int c = 0; c < 2; ++c)
                x[c] = v.delayWetOnly ? d[c] : x[c] + d[c] * v.delayWet;
        }

        for (int c = 0; c < 2; ++c)
            w[c][i] = (v.shaper ? dc.process (x[c], c) : x[c]) * out;
    }

    if (v.special == 4)
    {
        juce::Reverb::Parameters rp;
        rp.roomSize = 0.3f + v.spA * 0.68f;
        rp.damping = v.spB;
        rp.width = v.spC;
        rp.wetLevel = 1.0f;
        rp.dryLevel = 0.0f;
        reverb.setParameters (rp);
        reverb.processStereo (w[0], w[1], n);
    }

    for (int i = 0; i < n; ++i)
    {
        const float g = g0 + (g1 - g0) * (float) (i + 1) / (float) n;
        for (int c = 0; c < 2; ++c)
        {
            const float dry = io[c][i];
            const float y = dry * (1.0f - v.wetMix) + w[c][i] * v.wetMix * v.wetLevel;
            io[c][i] = dry + g * (y - dry);
        }
    }
}

void UnitProcessor::process (juce::AudioBuffer<float>& buf, int numSamples, const SlotDesc& d, const UnitParams& p, int osStages, double bpm)
{
    const bool engaged = ! p.bypassed && (! d.isCustom || d.customEngaged);
    sPrimary.setTargetValue (p.primary);
    sTone.setTargetValue (p.tone);
    sLevel.setTargetValue (p.level);
    sMix.setTargetValue (p.mix);
    sEngaged.setTargetValue (engaged ? 1.0f : 0.0f);
    for (int k = 0; k < kMaxKnobs; ++k)
        sKnob[(size_t) k].setTargetValue (d.knobs[(size_t) k].value);

    if (! primed)
    {
        for (auto* s : { &sPrimary, &sTone, &sLevel, &sMix, &sEngaged })
            s->setCurrentAndTargetValue (s->getTargetValue());
        for (auto& s : sKnob)
            s.setCurrentAndTargetValue (s.getTargetValue());
        primed = true;
    }

    float* L = buf.getWritePointer (0);
    float* R = buf.getNumChannels() > 1 ? buf.getWritePointer (1) : L;
    const bool nl = isNonlinear (d);
    const bool isCab = ! d.isCustom && d.arch == Arch::cabinet;

    if (isCab)
    {
        wet.copyFrom (0, 0, L, numSamples);
        wet.copyFrom (1, 0, R, numSamples);
        juce::dsp::AudioBlock<float> wb (wet);
        auto sub = wb.getSubBlock (0, (size_t) numSamples);
        cabinet.process (juce::dsp::ProcessContextReplacing<float> (sub));
    }

    juce::dsp::AudioBlock<float> whole (buf);

    for (int pos = 0; pos < numSamples;)
    {
        const int len = juce::jmin (kChunk, numSamples - pos);
        UnitParams sp = p;
        sp.primary = sPrimary.skip (len);
        sp.tone = sTone.skip (len);
        sp.level = sLevel.skip (len);
        sp.mix = sMix.skip (len);
        float kv[kMaxKnobs];
        for (int k = 0; k < kMaxKnobs; ++k)
            kv[k] = sKnob[(size_t) k].skip (len);
        const float g0 = sEngaged.getCurrentValue();
        const float g1 = sEngaged.skip (len);

        if (isCab)
        {
            cabLow.lowShelf (sr, 120.0, 0.707, (sp.primary - 0.5f) * 10.0f);
            cabHigh.highShelf (sr, 4000.0, 0.707, (sp.tone - 0.5f) * 12.0f);
            const float lvl = 0.45f + sp.level * 0.9f;
            float* io[2] = { L + pos, R + pos };
            for (int i = 0; i < len; ++i)
            {
                const float g = g0 + (g1 - g0) * (float) (i + 1) / (float) len;
                for (int c = 0; c < 2; ++c)
                {
                    const float dry = io[c][i];
                    const float wv = cabHigh.process (cabLow.process (wet.getSample (c, pos + i), c), c);
                    const float y = dry * (1.0f - sp.mix) + wv * sp.mix * lvl;
                    io[c][i] = dry + g * (y - dry);
                }
            }
        }
        else if (nl)
        {
            auto& os = osStages >= 2 ? *os4 : *os2;
            auto blk = whole.getSubBlock ((size_t) pos, (size_t) len);
            auto up = os.processSamplesUp (blk);
            const Voice v = deriveVoice (d, sp, kv, bpm);
            runChunk (up.getChannelPointer (0), up.getChannelPointer (1), (int) up.getNumSamples(),
                      sr * (double) os.getOversamplingFactor(), v, g0, g1);
            os.processSamplesDown (blk);
        }
        else if (g0 > 0.0f || g1 > 0.0f)
        {
            const Voice v = deriveVoice (d, sp, kv, bpm);
            runChunk (L + pos, R + pos, len, sr, v, g0, g1);
        }

        pos += len;
    }
}
} // namespace ModularSoundTech
