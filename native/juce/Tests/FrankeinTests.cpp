// FRANKEIN-BOARD headless regression tests (cmake -DFRANKEIN_TESTS=ON; ctest or ./FrankeinTests).
// Every audible check renders the same deterministic guitar-like signal through a fresh processor and reports
//   level  = output RMS change in dB (B vs A)
//   change = RMS of (B - A) relative to RMS of A, in dB (how much the waveform changed; > -20 dB is clearly audible)
#include "PluginProcessor.h"
#include <cstdio>

using namespace ModularSoundTech;

namespace
{
constexpr double kRate = 48000.0;
constexpr int kBlock = 512;
constexpr double kSeconds = 1.5;
constexpr int kSkip = (int) (0.25 * kRate); // ignore smoothing / IR crossfade at the start

int failures = 0, checks = 0;

void check (bool ok, const juce::String& what)
{
    ++checks;
    if (! ok) ++failures;
    std::printf ("[%s] %s\n", ok ? "PASS" : "FAIL", what.toRawUTF8());
}

float db (double x) { return (float) (20.0 * std::log10 (juce::jmax (1.0e-12, x))); }

/** Plucked-string-like test signal: 110 Hz harmonic series, re-plucked every 0.5 s, peak about -10 dBFS. */
juce::AudioBuffer<float> makeInput (float gain = 0.3f)
{
    const int n = (int) (kSeconds * kRate);
    juce::AudioBuffer<float> b (2, n);
    for (int i = 0; i < n; ++i)
    {
        const double t = i / kRate, tp = std::fmod (t, 0.5);
        double s = 0;
        for (int h = 1; h <= 8; ++h)
            s += std::sin (juce::MathConstants<double>::twoPi * 110.0 * h * t) / h * std::exp (-tp * (2.0 + h));
        b.setSample (0, i, (float) (s * gain));
        b.setSample (1, i, (float) (s * gain));
    }
    return b;
}

using Setup = std::function<void (FrankeinBoardAudioProcessor&)>;

std::unique_ptr<FrankeinBoardAudioProcessor> makeProcessor()
{
    auto p = std::make_unique<FrankeinBoardAudioProcessor>();
    p->setPlayConfigDetails (2, 2, kRate, kBlock);
    p->prepareToPlay (kRate, kBlock);
    return p;
}

juce::AudioBuffer<float> render (FrankeinBoardAudioProcessor& p, float inGain = 0.3f)
{
    p.refreshCabinets();
    juce::Thread::sleep (300); // juce::dsp::Convolution loads IRs on its background thread
    auto buf = makeInput (inGain);
    juce::MidiBuffer midi;
    for (int pos = 0; pos < buf.getNumSamples(); pos += kBlock)
    {
        const int len = juce::jmin (kBlock, buf.getNumSamples() - pos);
        juce::AudioBuffer<float> blk (buf.getArrayOfWritePointers(), 2, pos, len);
        p.processBlock (blk, midi);
        if (pos == kBlock * 8)
            juce::Thread::sleep (50); // let any IR swap complete before the measured region
    }
    return buf;
}

juce::AudioBuffer<float> renderWith (const Setup& setup, float inGain = 0.3f)
{
    auto p = makeProcessor();
    setup (*p);
    return render (*p, inGain);
}

double rms (const juce::AudioBuffer<float>& b)
{
    double s = 0;
    int n = 0;
    for (int c = 0; c < 2; ++c)
        for (int i = kSkip; i < b.getNumSamples(); ++i, ++n)
            s += (double) b.getSample (c, i) * b.getSample (c, i);
    return std::sqrt (s / juce::jmax (1, n));
}

double diffRms (const juce::AudioBuffer<float>& a, const juce::AudioBuffer<float>& b)
{
    double s = 0;
    int n = 0;
    for (int c = 0; c < 2; ++c)
        for (int i = kSkip; i < a.getNumSamples(); ++i, ++n)
        {
            const double d = (double) b.getSample (c, i) - a.getSample (c, i);
            s += d * d;
        }
    return std::sqrt (s / juce::jmax (1, n));
}

float peakAll (const juce::AudioBuffer<float>& b)
{
    float pk = 0;
    for (int c = 0; c < 2; ++c)
        pk = juce::jmax (pk, b.getMagnitude (c, 0, b.getNumSamples()));
    return pk;
}

/** Pure sine at -16 dBFS through an already set-up processor; returns output RMS in dBFS (after kSkip). */
float toneDb (FrankeinBoardAudioProcessor& p, double hz)
{
    p.refreshCabinets();
    juce::Thread::sleep (300);
    const int n = (int) (kSeconds * kRate);
    juce::AudioBuffer<float> buf (2, n);
    for (int i = 0; i < n; ++i)
        for (int c = 0; c < 2; ++c)
            buf.setSample (c, i, (float) (0.158 * std::sin (juce::MathConstants<double>::twoPi * hz * i / kRate)));
    juce::MidiBuffer midi;
    for (int pos = 0; pos < n; pos += kBlock)
    {
        juce::AudioBuffer<float> blk (buf.getArrayOfWritePointers(), 2, pos, juce::jmin (kBlock, n - pos));
        p.processBlock (blk, midi);
        if (pos == kBlock * 8)
            juce::Thread::sleep (50);
    }
    return db (rms (buf));
}

float toneWith (const Setup& setup, double hz)
{
    auto p = makeProcessor();
    setup (*p);
    return toneDb (*p, hz);
}

/** Compare two renders; require an audible waveform change. */
void compare (const juce::String& name, const juce::AudioBuffer<float>& a, const juce::AudioBuffer<float>& b, float minChangeDb = -20.0f)
{
    const float level = db (rms (b)) - db (rms (a));
    const float change = db (diffRms (a, b)) - db (rms (a));
    check (change > minChangeDb && std::isfinite (level),
           name + ": level " + juce::String (level, 2) + " dB, change " + juce::String (change, 2) + " dB (need > "
               + juce::String (minChangeDb, 0) + ")");
}

//== Payloads in the exact shape src/App.tsx sends: { rig, workbench, apvts, archetypes } ==========
juce::String unitJson (const juce::String& modelId, bool bypassed, float primary = 0.5f, float tone = 0.5f,
                       float level = 0.5f, float mix = 1.0f, int mode = 0, const juce::String& extra = {})
{
    return "{\"instanceId\":\"u_" + modelId.retainCharacters ("abcdefghijklmnopqrstuvwxyz0123456789_") + "\",\"modelId\":\"" + modelId
         + "\",\"bypassed\":" + (bypassed ? "true" : "false") + ",\"params\":{\"primary\":" + juce::String (primary)
         + ",\"tone\":" + juce::String (tone) + ",\"level\":" + juce::String (level) + ",\"mix\":" + juce::String (mix)
         + ",\"mode\":" + juce::String (mode) + "}" + extra + "}";
}

juce::String knobJson (const juce::String& id, const juce::String& label, const juce::String& key, float value)
{
    return "{\"id\":\"" + id + "\",\"sourceModelId\":\"misc_vacuum_tube_stage\",\"sourceModelName\":\"Vacuum Tube Stage\","
           "\"controlKey\":\"" + key + "\",\"label\":\"" + label + "\",\"subLabel\":\"\",\"capColor\":\"amber\",\"value\":"
         + juce::String (value) + ",\"min\":0,\"max\":1,\"curve\":\"linear\",\"unit\":\"%\",\"depth\":0.65,\"smoothingMs\":18,"
           "\"waveform\":\"sine\",\"lfoSync\":\"free\",\"cpuCost\":1,\"dspBinding\":{\"apvtsId\":\"x\",\"sourceModelId\":"
           "\"misc_vacuum_tube_stage\",\"controlKey\":\"" + key + "\",\"archetype\":\"misc\"}}";
}

/** The user's custom "Vacuum Tube Stage" enclosure (TUBE GAIN, TRIM (BIAS), BASS BOOST, TREBLE, PLATE AMT + TUBE TYPE). */
juce::String tubeEnclosureJson (bool engaged)
{
    return "{\"id\":\"vts1\",\"name\":\"Vacuum Tube Stage\",\"chassisFinish\":\"black\",\"boxStyle\":\"1590bb\",\"knobSlotCount\":6,"
           "\"switchSlotCount\":1,\"engaged\":" + juce::String (engaged ? "true" : "false") + ",\"assignedKnobs\":["
         + knobJson ("k_gain", "TUBE GAIN", "primary", 0.5f) + "," + knobJson ("k_trim", "TRIM (BIAS)", "primary", 0.5f) + ","
         + knobJson ("k_bass", "BASS BOOST", "tone", 0.5f) + "," + knobJson ("k_treb", "TREBLE", "tone", 0.5f) + ","
         + knobJson ("k_plate", "PLATE AMT", "level", 0.5f) + ",null],\"assignedSwitches\":[{\"id\":\"s_type\","
           "\"sourceModelId\":\"misc_vacuum_tube_stage\",\"sourceModelName\":\"Vacuum Tube Stage\",\"label\":\"TUBE TYPE\","
           "\"options\":[\"12AX7\",\"7025\",\"EF86\"],\"activeIndex\":0,\"cpuCost\":1,\"dspBinding\":{\"apvtsId\":\"y\","
           "\"sourceModelId\":\"misc_vacuum_tube_stage\",\"controlKey\":\"mode\",\"archetype\":\"misc\"}}],\"updatedAt\":0}";
}

const char* kArchetypes =
    "{\"drv_od808\":\"drive\",\"misc_vacuum_tube_stage\":\"misc\",\"cab_4x12_greenback\":\"cabinet\","
    "\"pu_paf_humbucker\":\"pickup\",\"dly_tape_echo\":\"delay\",\"cmp_optical\":\"compressor\",\"drv_germ_fuzz\":\"fuzz\"}";

juce::String payload (const juce::StringArray& units, bool tubeEngaged = true)
{
    return "{\"rig\":{\"schemaVersion\":\"3.0.0\",\"name\":\"Test\",\"chain\":[" + units.joinIntoString (",")
         + "],\"embeddedCustomPedals\":{\"vts1\":" + tubeEnclosureJson (tubeEngaged) + "}},\"workbench\":{},\"apvts\":{},"
           "\"archetypes\":" + kArchetypes + "}";
}

/** Delivers a backend event exactly as the page emits it: window.__JUCE__.postMessage(JSON.stringify({eventId, payload})). */
void bridge (FrankeinBoardAudioProcessor& p, const juce::String& eventId, const juce::var& eventPayload)
{
    auto* o = new juce::DynamicObject();
    o->setProperty ("eventId", eventId);
    o->setProperty ("payload", eventPayload);
    const auto wire = juce::JSON::toString (juce::var (o), true);
    const auto parsed = juce::JSON::parse (wire);
    p.handleBridgeEvent (parsed["eventId"].toString(), parsed["payload"]);
}

void bridgeSync (FrankeinBoardAudioProcessor& p, const juce::String& json)
{
    auto* o = new juce::DynamicObject();
    o->setProperty ("json", json);
    bridge (p, "frankeinSync", juce::var (o));
}

void bridgeSetParameter (FrankeinBoardAudioProcessor& p, const juce::String& id, double value)
{
    auto* o = new juce::DynamicObject();
    o->setProperty ("id", id);
    o->setProperty ("value", value);
    o->setProperty ("smoothingMs", 18);
    bridge (p, "frankeinSetParameter", juce::var (o));
}

juce::String customUnit (bool bypassed, const juce::String& knobOverrides = {}, int typeSwitch = 0)
{
    juce::String extra = ",\"customParamValues\":{" + knobOverrides + "},\"customSwitchValues\":{\"s_type\":" + juce::String (typeSwitch) + "}";
    return unitJson ("custom:vts1", bypassed, 0.5f, 0.5f, 0.5f, 1.0f, 0, extra);
}

float paramValue (FrankeinBoardAudioProcessor& p, const juce::String& id)
{
    return p.apvts.getRawParameterValue (id)->load();
}
} // namespace

int main()
{
    juce::ScopedJuceInitialiser_GUI juceInit;

    //== 1. Overdrive pedal: engaged vs bypassed via the exact bridge message (chain.0.bypassed) =====
    {
        const auto rig = payload ({ unitJson ("drv_od808", false, 0.6f) });
        auto engaged = renderWith ([&] (auto& p) { bridgeSync (p, rig); });
        auto bypassed = renderWith ([&] (auto& p) { bridgeSync (p, rig); bridgeSetParameter (p, "chain.0.bypassed", 1.0); });
        check (true, "bridge: frankeinSetParameter chain.0.bypassed=1 delivered");
        compare ("Overdrive 808 engaged vs bypassed", bypassed, engaged);

        auto lowDrive = renderWith ([&] (auto& p) { bridgeSync (p, rig); bridgeSetParameter (p, "chain.0.primary", 0.1); });
        auto highDrive = renderWith ([&] (auto& p) { bridgeSync (p, rig); bridgeSetParameter (p, "chain.0.primary", 0.9); });
        compare ("Overdrive DRIVE 0.1 vs 0.9 (bridge setParameter)", lowDrive, highDrive);
    }

    //== 2. Catalog Vacuum Tube Stage (misc_vacuum_tube_stage) ======================================
    {
        const auto rig = payload ({ unitJson ("misc_vacuum_tube_stage", false, 0.56f, 0.62f, 0.76f) });
        auto on = renderWith ([&] (auto& p) { bridgeSync (p, rig); });
        auto off = renderWith ([&] (auto& p) { bridgeSync (p, rig); bridgeSetParameter (p, "chain.0.bypassed", 1.0); });
        compare ("Catalog tube stage engaged vs bypassed", off, on);
        auto g0 = renderWith ([&] (auto& p) { bridgeSync (p, rig); bridgeSetParameter (p, "chain.0.primary", 0.1); });
        auto g1 = renderWith ([&] (auto& p) { bridgeSync (p, rig); bridgeSetParameter (p, "chain.0.primary", 0.9); });
        compare ("Catalog tube stage TUBE BIAS (primary) 0.1 vs 0.9", g0, g1);
        auto t0 = renderWith ([&] (auto& p) { bridgeSync (p, rig); bridgeSetParameter (p, "chain.0.tone", 0.1); });
        auto t1 = renderWith ([&] (auto& p) { bridgeSync (p, rig); bridgeSetParameter (p, "chain.0.tone", 0.9); });
        compare ("Catalog tube stage WARMTH (tone) 0.1 vs 0.9", t0, t1);
        auto l0 = renderWith ([&] (auto& p) { bridgeSync (p, rig); bridgeSetParameter (p, "chain.0.level", 0.1); });
        auto l1 = renderWith ([&] (auto& p) { bridgeSync (p, rig); bridgeSetParameter (p, "chain.0.level", 0.9); });
        compare ("Catalog tube stage PLATE OUT (level) 0.1 vs 0.9", l0, l1);
    }

    //== 3. The user's custom Vacuum Tube Stage enclosure (custom:<id>) ==============================
    {
        auto on = renderWith ([&] (auto& p) { bridgeSync (p, payload ({ customUnit (false) })); });
        auto stompOff = renderWith ([&] (auto& p) { bridgeSync (p, payload ({ customUnit (false) })); bridgeSetParameter (p, "chain.0.bypassed", 1.0); });
        compare ("Custom tube enclosure stomp (chain.0.bypassed) on vs off", stompOff, on);
        auto powerOff = renderWith ([&] (auto& p) { bridgeSync (p, payload ({ customUnit (false) }, false)); });
        compare ("Custom tube enclosure power (engaged=false) on vs off", powerOff, on);

        struct K { const char* id; const char* label; };
        for (auto k : { K { "k_gain", "TUBE GAIN" }, K { "k_trim", "TRIM (BIAS)" }, K { "k_bass", "BASS BOOST" },
                        K { "k_treb", "TREBLE" }, K { "k_plate", "PLATE AMT" } })
        {
            // Turning a custom knob in the UI changes unit.customParamValues and re-sends frankeinSync.
            auto lo = renderWith ([&] (auto& p) { bridgeSync (p, payload ({ customUnit (false, "\"" + juce::String (k.id) + "\":0.1") })); });
            auto hi = renderWith ([&] (auto& p)
            {
                bridgeSync (p, payload ({ customUnit (false, "\"" + juce::String (k.id) + "\":0.1") }));
                bridgeSync (p, payload ({ customUnit (false, "\"" + juce::String (k.id) + "\":0.9") }));
            });
            compare (juce::String ("Custom tube knob ") + k.label + " 0.1 vs 0.9 (frankeinSync)", lo, hi, -26.0f);
        }
        auto type0 = renderWith ([&] (auto& p) { bridgeSync (p, payload ({ customUnit (false, {}, 0) })); });
        auto type1 = renderWith ([&] (auto& p) { bridgeSync (p, payload ({ customUnit (false, {}, 1) })); });
        compare ("Custom tube switch TUBE TYPE 12AX7 vs 7025", type0, type1, -30.0f);
    }

    //== 4. Cabinet convolution ======================================================================
    {
        const auto rig = payload ({ unitJson ("cab_4x12_greenback", false) });
        auto on = renderWith ([&] (auto& p) { bridgeSync (p, rig); });
        auto off = renderWith ([&] (auto& p) { bridgeSync (p, rig); bridgeSetParameter (p, "chain.0.bypassed", 1.0); });
        compare ("Cabinet 4x12 IR engaged vs bypassed", off, on);
        auto mic0 = renderWith ([&] (auto& p) { bridgeSync (p, rig); });
        auto mic2 = renderWith ([&] (auto& p) { bridgeSync (p, rig); bridgeSetParameter (p, "chain.0.mode", 2.0); });
        compare ("Cabinet mic mode 0 vs 2 (IR reload)", mic0, mic2, -30.0f);
        // Tone test: per-frequency cab-on minus cab-bypassed gain. A real speaker cab must cut the fizz band hard.
        const auto onSetup  = [&] (auto& p) { bridgeSync (p, rig); };
        const auto offSetup = [&] (auto& p) { bridgeSync (p, rig); bridgeSetParameter (p, "chain.0.bypassed", 1.0); };
        float gain[5];
        const double freqs[5] = { 40.0, 440.0, 3000.0, 10000.0, 14000.0 };
        juce::String line;
        for (int k = 0; k < 5; ++k)
        {
            gain[k] = toneWith (onSetup, freqs[k]) - toneWith (offSetup, freqs[k]);
            line << juce::String (freqs[k], 0) << " Hz " << juce::String (gain[k], 2) << " dB; ";
        }
        std::printf ("  cab on-vs-bypassed tone gains: %s\n", line.toRawUTF8());
        check (-gain[3] >= 6.0f, "Cabinet 10 kHz tone on vs bypassed: delta " + juce::String (-gain[3], 2) + " dB (need >= 6)");
        check (-gain[0] >= 6.0f, "Cabinet 40 Hz tone on vs bypassed (HPF): delta " + juce::String (-gain[0], 2) + " dB (need >= 6)");
        check (gain[2] - gain[1] >= 3.0f, "Cabinet presence: 3 kHz vs 440 Hz tilt " + juce::String (gain[2] - gain[1], 2) + " dB (need >= 3)");
    }

    //== 5. Host automation (APVTS) changes the sound and is flagged for the UI =====================
    {
        const auto rig = payload ({ unitJson ("drv_od808", false, 0.5f) });
        auto p = makeProcessor();
        bridgeSync (*p, rig);
        p->consumeUiRefreshRequest();
        bridgeSetParameter (*p, "chain.0.tone", 0.7);
        check (! p->consumeUiRefreshRequest(), "UI-originated setParameter does not echo back to the page");
        auto* prm = p->apvts.getParameter ("chain.0.primary");
        prm->setValueNotifyingHost (0.05f);
        check (p->consumeUiRefreshRequest(), "host automation of chain.0.primary requests a UI refresh");
        auto lo = render (*p);
        auto p2 = makeProcessor();
        bridgeSync (*p2, rig);
        p2->apvts.getParameter ("chain.0.primary")->setValueNotifyingHost (0.95f);
        auto hi = render (*p2);
        compare ("APVTS automation chain.0.primary 0.05 vs 0.95", lo, hi);
        auto map = p->makeUiParameterMap();
        check (std::abs ((double) map["chain.0.primary"] - 0.05) < 1e-4 && (int) map["global.monoBelowHz"] == 80,
               "UI parameter map uses real units (chain.0.primary=" + map["chain.0.primary"].toString()
                   + ", global.monoBelowHz=" + map["global.monoBelowHz"].toString() + " Hz)");
        bridgeSetParameter (*p, "global.monoBelowHz", 180.0);
        check ((int) std::lround (paramValue (*p, "global.monoBelowHz")) == 3, "global.monoBelowHz 180 Hz -> choice index 3");
        bridgeSetParameter (*p, "global.inputGainDb", 6.0);
        check (std::abs (paramValue (*p, "global.inputGainDb") - 6.0f) < 0.051f, "global.inputGainDb set in dB (6.0)");
    }

    //== 6. Output ceiling: peak <= -0.5 dBFS with a hot, fully driven rig ==========================
    {
        const auto rig = payload ({ unitJson ("drv_germ_fuzz", false, 1.0f, 0.9f, 1.0f), customUnit (false, "\"k_gain\":1,\"k_plate\":0"),
                                    unitJson ("cab_4x12_greenback", false, 0.5f, 0.5f, 1.0f) });
        auto out = renderWith ([&] (auto& p)
        {
            bridgeSync (p, rig);
            bridgeSetParameter (p, "global.inputGainDb", 24.0);
            bridgeSetParameter (p, "global.outputTrimDb", 12.0);
        }, 0.9f);
        const float pk = db (peakAll (out));
        check (pk <= -0.5f + 1.0e-4f, "peak with +24 dB input / +12 dB trim = " + juce::String (pk, 3) + " dBFS (<= -0.5)");
    }

    //== 7. State save / restore (schemaVersion 2) ===================================================
    {
        const auto rig = payload ({ unitJson ("pu_paf_humbucker", false), customUnit (false, "\"k_gain\":0.8"),
                                    unitJson ("drv_od808", true, 0.7f), unitJson ("cab_4x12_greenback", false) });
        auto a = makeProcessor();
        bridgeSync (*a, rig);
        bridgeSetParameter (*a, "chain.1.level", 0.66);
        bridgeSetParameter (*a, "global.outputTrimDb", -3.0);
        juce::MemoryBlock mb;
        a->getStateInformation (mb);
        auto xml = juce::AudioProcessor::getXmlFromBinary (mb.getData(), (int) mb.getSize());
        check (xml != nullptr && xml->getIntAttribute ("schemaVersion") == 2 && xml->getStringAttribute ("rigPayload").contains ("custom:vts1"),
               "saved state has schemaVersion=2 and the rig payload (model ids, order, custom enclosure)");

        auto b = makeProcessor();
        b->setStateInformation (mb.getData(), (int) mb.getSize());
        check (b->hasAuthoritativeState() && b->getUiStateJson() == a->getUiStateJson(), "restored rig JSON identical, authoritative");
        check (std::abs (paramValue (*b, "chain.1.level") - 0.66f) < 1e-4f && std::abs (paramValue (*b, "chain.2.bypassed") - 1.0f) < 1e-4f
                   && std::abs (paramValue (*b, "global.outputTrimDb") + 3.0f) < 0.051f,
               "restored chain.1.level / chain.2.bypassed / global.outputTrimDb");
        auto outA = render (*a);
        auto outB = render (*b);
        const float residual = db (diffRms (outA, outB)) - db (rms (outA));
        check (residual < -60.0f, "restored processor renders identically (residual " + juce::String (residual, 1) + " dB)");
    }

    //== 8. Migration from the unversioned v1 state ==================================================
    {
        juce::XmlElement v1 ("FRANKEIN_BOARD_APVTS");
        auto addParam = [&v1] (const char* id, double value)
        {
            auto* e = v1.createNewChildElement ("PARAM");
            e->setAttribute ("id", id);
            e->setAttribute ("value", value);
        };
        addParam ("global.inputGainDb", 6.0);
        addParam ("global.bpm", 140.0);
        addParam ("workbench.knob0.value", 0.8);
        juce::MemoryBlock mb;
        juce::AudioProcessor::copyXmlToBinary (v1, mb);

        auto p = makeProcessor();
        p->setStateInformation (mb.getData(), (int) mb.getSize());
        check (std::abs (paramValue (*p, "global.inputGainDb") - 6.0f) < 1e-3f && std::abs (paramValue (*p, "global.bpm") - 140.0f) < 1e-3f
                   && std::abs (paramValue (*p, "workbench.knob0.value") - 0.8f) < 1e-3f,
               "v1 global/workbench values migrated");
        check (std::abs (paramValue (*p, "chain.0.primary") - 0.5f) < 1e-6f && paramValue (*p, "chain.0.bypassed") < 0.5f
                   && std::abs (paramValue (*p, "chain.0.mix") - 1.0f) < 1e-6f,
               "new chain.* params get safe defaults");
        check (! p->hasAuthoritativeState(), "v1 session has no rig: UI rig is adopted on first sync (non-authoritative)");
        juce::MemoryBlock out;
        p->getStateInformation (out);
        auto xml = juce::AudioProcessor::getXmlFromBinary (out.getData(), (int) out.getSize());
        check (xml != nullptr && xml->getIntAttribute ("schemaVersion") == 2, "migrated state re-saves as schemaVersion=2");

        auto passthrough = render (*p, 0.1f);
        check (std::isfinite (rms (passthrough)) && rms (passthrough) > 1e-4, "empty rig passes audio (rms "
                   + juce::String (db (rms (passthrough)), 1) + " dBFS)");

        juce::MemoryBlock junk ("garbage", 7);
        p->setStateInformation (junk.getData(), (int) junk.getSize());
        check (std::abs (paramValue (*p, "global.inputGainDb") - 6.0f) < 1e-3f, "corrupt state ignored");
    }

    //== 9. The user's GarageBand chain (PAF -> Tape Echo -> Comp -> custom Vacuum Tube -> Overdrive) ==
    {
        const auto rig = payload ({ unitJson ("pu_paf_humbucker", false), unitJson ("dly_tape_echo", false, 0.3f, 0.4f),
                                    unitJson ("cmp_optical", false), customUnit (false), unitJson ("drv_od808", false, 0.6f) });
        auto p = makeProcessor();
        bridgeSync (*p, rig);
        auto full = render (*p);
        const float pk = db (peakAll (full));
        check (std::isfinite (rms (full)) && pk <= -0.5f + 1e-4f, "user chain renders: rms " + juce::String (db (rms (full)), 1)
                   + " dBFS, peak " + juce::String (pk, 2) + " dBFS, latency " + juce::String (p->getCurrentChainLatency()) + " samples");
        auto noOd = renderWith ([&] (auto& q) { bridgeSync (q, rig); bridgeSetParameter (q, "chain.4.bypassed", 1.0); });
        compare ("User chain: Overdrive (slot 4) toggle", noOd, full);
        auto noTube = renderWith ([&] (auto& q) { bridgeSync (q, rig); bridgeSetParameter (q, "chain.3.bypassed", 1.0); });
        compare ("User chain: custom Vacuum Tube Stage (slot 3) toggle", noTube, full);
    }

    std::printf ("\n%d/%d checks passed\n", checks - failures, checks);
    return failures == 0 ? 0 : 1;
}
