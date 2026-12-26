#include "PluginProcessor.h"
#if ! FRANKEIN_HEADLESS
 #include "PluginEditor.h"
#endif
#include <cmath>

namespace ModularSoundTech
{
namespace
{
const int kMonoHz[] = { 0, 80, 120, 180, 250 };
const juce::Identifier kRigPayloadId ("rigPayload");
const juce::Identifier kSchemaId ("schemaVersion");
constexpr int kDryDelaySize = 8192; // >= 16 slots x 4x-oversampling latency

juce::String chainId (int slot, const char* field) { return "chain." + juce::String (slot) + "." + field; }
} // namespace

FrankeinBoardAudioProcessor::FrankeinBoardAudioProcessor()
    : AudioProcessor (BusesProperties()
                          .withInput  ("Input",  juce::AudioChannelSet::stereo(), true)
                          .withOutput ("Output", juce::AudioChannelSet::stereo(), true)),
      apvts (*this, nullptr, "FRANKEIN_BOARD_APVTS", createParameterLayout())
{
    auto raw = [this] (const juce::String& id) { auto* p = apvts.getRawParameterValue (id); jassert (p != nullptr); return p; };
    pInputDb = raw ("global.inputGainDb");       pMasterMix = raw ("global.masterMix");
    pOutDb = raw ("global.outputTrimDb");        pBpm = raw ("global.bpm");
    pOversampling = raw ("global.oversampling"); pEcoShed = raw ("global.ecoShedEnabled");
    pLimOn = raw ("global.limiterEnabled");      pLimCeil = raw ("global.limiterCeilingDb");
    pBalance = raw ("global.lrBalance");         pDcOn = raw ("global.dcBlockEnabled");
    pMonoBelow = raw ("global.monoBelowHz");

    for (int i = 0; i < kMaxSlots; ++i)
    {
        auto& c = chainParams[(size_t) i];
        c.bypassed = raw (chainId (i, "bypassed")); c.primary = raw (chainId (i, "primary"));
        c.tone = raw (chainId (i, "tone"));         c.level = raw (chainId (i, "level"));
        c.mix = raw (chainId (i, "mix"));           c.mode = raw (chainId (i, "mode"));
    }

    for (auto* p : getParameters())
        if (auto* rp = dynamic_cast<juce::RangedAudioParameter*> (p))
            apvts.addParameterListener (rp->paramID, this);

    apvts.state.setProperty (kSchemaId, kStateSchemaVersion, nullptr);
    for (int c = 0; c < 2; ++c)
        dryDelay[c].assign ((size_t) kDryDelaySize, 0.0f);

    startTimerHz (10); // cabinet IR follow-up when chain.<i>.mode is automated
}

FrankeinBoardAudioProcessor::~FrankeinBoardAudioProcessor()
{
    stopTimer();
    cancelPendingUpdate();
    for (auto* p : getParameters())
        if (auto* rp = dynamic_cast<juce::RangedAudioParameter*> (p))
            apvts.removeParameterListener (rp->paramID, this);
}

juce::AudioProcessorValueTreeState::ParameterLayout
FrankeinBoardAudioProcessor::createParameterLayout()
{
    std::vector<std::unique_ptr<juce::RangedAudioParameter>> params;

    // Global Rig Controls (IDs unchanged since v1 so existing sessions/automation keep working)
    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        "global.inputGainDb", "Input Gain", juce::NormalisableRange<float> (-24.0f, 24.0f, 0.1f), 0.0f));
    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        "global.masterMix", "Master Mix", juce::NormalisableRange<float> (0.0f, 1.0f, 0.001f), 1.0f));
    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        "global.outputTrimDb", "Output Trim", juce::NormalisableRange<float> (-24.0f, 12.0f, 0.1f), 0.0f));
    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        "global.bpm", "Tempo BPM", juce::NormalisableRange<float> (40.0f, 240.0f, 1.0f), 118.0f));
    params.push_back (std::make_unique<juce::AudioParameterChoice> (
        "global.oversampling", "Oversampling", juce::StringArray { "eco2x", "hq4x" }, 1));
    params.push_back (std::make_unique<juce::AudioParameterBool> (
        "global.ecoShedEnabled", "Auto Eco CPU Shed", true));
    params.push_back (std::make_unique<juce::AudioParameterBool> (
        "global.limiterEnabled", "Brickwall Limiter Enabled", true));
    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        "global.limiterCeilingDb", "Limiter Ceiling dBFS", juce::NormalisableRange<float> (-6.0f, -0.1f, 0.1f), -0.5f));
    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        "global.lrBalance", "L/R Stereo Balance", juce::NormalisableRange<float> (-1.0f, 1.0f, 0.01f), 0.0f));
    params.push_back (std::make_unique<juce::AudioParameterBool> (
        "global.dcBlockEnabled", "20 Hz DC Blocker", true));
    params.push_back (std::make_unique<juce::AudioParameterChoice> (
        "global.monoBelowHz", "Mono-Below Guard Hz", juce::StringArray { "0", "80", "120", "180", "250" }, 1));

    // Custom Workbench Enclosure Controls (up to 6 knobs + 3 switches)
    params.push_back (std::make_unique<juce::AudioParameterBool> ("workbench.engaged", "Enclosure Engaged", true));

    for (int i = 0; i < 6; ++i)
    {
        const auto prefix = "workbench.knob" + juce::String (i);
        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            prefix + ".value", "Knob " + juce::String (i + 1) + " Value", 0.0f, 1.0f, 0.5f));
        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            prefix + ".depth", "Knob " + juce::String (i + 1) + " Depth", 0.0f, 1.0f, 0.65f));
        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            prefix + ".smoothingMs", "Knob " + juce::String (i + 1) + " Smoothing", 5.0f, 50.0f, 18.0f));
    }

    for (int i = 0; i < 3; ++i)
        params.push_back (std::make_unique<juce::AudioParameterInt> (
            "workbench.switch" + juce::String (i) + ".activeIndex", "Switch " + juce::String (i + 1), 0, 2, 0));

    // Serpentine chain slots: exactly the IDs sent by src/App.tsx buildApvtsMap() (chain.<idx>.*)
    for (int i = 0; i < kMaxSlots; ++i)
    {
        const auto name = "Slot " + juce::String (i + 1) + " ";
        params.push_back (std::make_unique<juce::AudioParameterBool> (chainId (i, "bypassed"), name + "Bypass", false));
        params.push_back (std::make_unique<juce::AudioParameterFloat> (chainId (i, "primary"), name + "Primary", 0.0f, 1.0f, 0.5f));
        params.push_back (std::make_unique<juce::AudioParameterFloat> (chainId (i, "tone"), name + "Tone", 0.0f, 1.0f, 0.5f));
        params.push_back (std::make_unique<juce::AudioParameterFloat> (chainId (i, "level"), name + "Level", 0.0f, 1.0f, 0.5f));
        params.push_back (std::make_unique<juce::AudioParameterFloat> (chainId (i, "mix"), name + "Mix", 0.0f, 1.0f, 1.0f));
        params.push_back (std::make_unique<juce::AudioParameterInt> (chainId (i, "mode"), name + "Mode", 0, 2, 0));
    }

    return { params.begin(), params.end() };
}

//==============================================================================
void FrankeinBoardAudioProcessor::prepareToPlay (double sampleRate, int samplesPerBlock)
{
    const juce::ScopedLock sl (prepareLock);
    currentRate = sampleRate > 0 ? sampleRate : 44100.0;
    maxBlock = juce::jmax (32, samplesPerBlock);

    for (auto& u : units)
        u.prepare (currentRate, maxBlock);
    unitHash.fill (0);

    dryBuf.setSize (2, maxBlock);
    for (int c = 0; c < 2; ++c)
        std::fill (dryDelay[c].begin(), dryDelay[c].end(), 0.0f);
    dryWrite = 0;

    dcHp.highPass (currentRate, 20.0, 0.7071);
    dcHp.reset();
    monoSideLp.reset();
    monoHz = -1.0f;

    for (auto* s : { &sInput, &sOutput, &sMaster, &sBalance })
        s->reset (currentRate, 0.018);
    sInput.setCurrentAndTargetValue (juce::Decibels::decibelsToGain (pInputDb->load()));
    sOutput.setCurrentAndTargetValue (juce::Decibels::decibelsToGain (pOutDb->load()));
    sMaster.setCurrentAndTargetValue (pMasterMix->load());
    sBalance.setCurrentAndTargetValue (pBalance->load());
    limiterEnv = 0.0f;

    // Load cabinet IRs for the current rig now (prepare() cleared them).
    for (auto& u : units)
        u.loadedCabKey = -1;
    {
        const juce::ScopedUnlock su (prepareLock);
        refreshCabinets();
    }

    lastOsStages = pOversampling->load() >= 0.5f ? 2 : 1;
    const juce::ScopedLock rl (rigLock);
    latencyTarget = computeChainLatency (rigBuffer.lastWritten(), lastOsStages);
    setLatencySamples (latencyTarget.load());
}

void FrankeinBoardAudioProcessor::releaseResources() {}

bool FrankeinBoardAudioProcessor::isBusesLayoutSupported (const BusesLayout& layouts) const
{
    const auto in = layouts.getMainInputChannelSet();
    return layouts.getMainOutputChannelSet() == juce::AudioChannelSet::stereo()
        && (in == juce::AudioChannelSet::stereo() || in == juce::AudioChannelSet::mono());
}

int FrankeinBoardAudioProcessor::computeChainLatency (const RigSnapshot& snap, int osStages) const
{
    int total = 0;
    for (int i = 0; i < snap.numSlots; ++i)
        if (snap.slots[(size_t) i].used)
            total += units[(size_t) i].latencyFor (snap.slots[(size_t) i], osStages);
    return total;
}

void FrankeinBoardAudioProcessor::processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer&)
{
    juce::ScopedNoDenormals noDenormals;

    const int numSamples = buffer.getNumSamples();
    if (numSamples <= 0 || buffer.getNumChannels() < 1)
        return;

    // Mono input bus -> duplicate onto the stereo output.
    if (buffer.getNumChannels() > 1 && getTotalNumInputChannels() == 1)
        buffer.copyFrom (1, 0, buffer, 0, 0, numSamples);
    for (int ch = 2; ch < buffer.getNumChannels(); ++ch)
        buffer.clear (ch, 0, numSamples);

    bool rigChanged = false;
    const RigSnapshot& snap = rigBuffer.read (rigChanged); // lock-free, no allocation

    const int osStages = pOversampling->load() >= 0.5f ? 2 : 1;
    const double bpm = (double) pBpm->load();
    const bool dcOn = pDcOn->load() >= 0.5f;
    const bool limOn = pLimOn->load() >= 0.5f;
    const float ceiling = juce::Decibels::decibelsToGain (juce::jlimit (-6.0f, -0.1f, pLimCeil->load()));
    const int monoIdx = juce::jlimit (0, 4, (int) std::lround (pMonoBelow->load()));
    const float wantMonoHz = (float) kMonoHz[monoIdx];
    if (wantMonoHz != monoHz)
    {
        monoHz = wantMonoHz;
        if (monoHz > 0.0f)
            monoSideLp.lowPass (currentRate, monoHz, 0.7071);
    }

    sInput.setTargetValue (juce::Decibels::decibelsToGain (pInputDb->load()));
    sOutput.setTargetValue (juce::Decibels::decibelsToGain (pOutDb->load()));
    sMaster.setTargetValue (juce::jlimit (0.0f, 1.0f, pMasterMix->load()));
    sBalance.setTargetValue (juce::jlimit (-1.0f, 1.0f, pBalance->load()));

    // Slot structure changes: reset processors whose model / enclosure layout changed.
    for (int i = 0; i < kMaxSlots; ++i)
    {
        const auto& d = snap.slots[(size_t) i];
        const std::uint32_t h = (i < snap.numSlots && d.used) ? (d.modelHash ^ 0x9e3779b9u) : 0u;
        if (h != unitHash[(size_t) i])
        {
            units[(size_t) i].reset();
            unitHash[(size_t) i] = h;
        }
    }

    const int latency = juce::jlimit (0, kDryDelaySize - 1, computeChainLatency (snap, osStages));
    if (latency != latencyTarget.load())
    {
        latencyTarget = latency;
        triggerAsyncUpdate(); // setLatencySamples on the message thread
    }

    float* chans[2] = { buffer.getWritePointer (0), buffer.getNumChannels() > 1 ? buffer.getWritePointer (1) : nullptr };
    float sumSq = 0.0f, peak = 0.0f, minGain = 1.0f;

    for (int pos = 0; pos < numSamples;)
    {
        const int len = juce::jmin (maxBlock, numSamples - pos);
        float* L = chans[0] + pos;
        float* R = chans[1] != nullptr ? chans[1] + pos : nullptr;
        float* const refs[2] = { L, R != nullptr ? R : dryBuf.getWritePointer (1) };
        if (R == nullptr)
            juce::FloatVectorOperations::copy (refs[1], L, len);

        // Input gain + L/R balance
        for (int n = 0; n < len; ++n)
        {
            const float g = sInput.getNextValue();
            const float bal = sBalance.getNextValue();
            refs[0][n] *= g * juce::jlimit (0.0f, 1.0f, 1.0f - juce::jmax (0.0f, bal));
            refs[1][n] *= g * juce::jlimit (0.0f, 1.0f, 1.0f - juce::jmax (0.0f, -bal));
        }

        // Latency-aligned dry copy for the master mix
        float* dry[2] = { dryBuf.getWritePointer (0), R != nullptr ? dryBuf.getWritePointer (1) : nullptr };
        {
            int w = dryWrite;
            for (int n = 0; n < len; ++n)
            {
                int r = w - latency;
                if (r < 0) r += kDryDelaySize;
                for (int c = 0; c < 2; ++c)
                {
                    dryDelay[c][(size_t) w] = refs[c][n];
                    if (dry[c] != nullptr) dry[c][n] = dryDelay[c][(size_t) r];
                }
                if (++w >= kDryDelaySize) w = 0;
            }
            dryWrite = w;
        }

        // Chain: slots in UI order
        juce::AudioBuffer<float> seg (refs, 2, len);
        for (int i = 0; i < snap.numSlots; ++i)
        {
            const auto& d = snap.slots[(size_t) i];
            if (! d.used)
                continue;
            const auto& cp = chainParams[(size_t) i];
            UnitParams up;
            up.bypassed = cp.bypassed->load() >= 0.5f;
            up.primary = cp.primary->load();
            up.tone = cp.tone->load();
            up.level = cp.level->load();
            up.mix = cp.mix->load();
            up.mode = juce::jlimit (0, 2, (int) std::lround (cp.mode->load()));
            units[(size_t) i].process (seg, len, d, up, osStages, bpm);
        }

        // Master mix -> DC HPF -> mono-below guard -> output trim -> brickwall limiter
        const float relCoef = (float) std::exp (-1.0 / (0.080 * currentRate));
        for (int n = 0; n < len; ++n)
        {
            const float m = sMaster.getNextValue();
            const float gOut = sOutput.getNextValue();
            float l = refs[0][n], r = refs[1][n];
            const float dl = dry[0][n], dr = dry[1] != nullptr ? dry[1][n] : dl;
            l = dl + m * (l - dl);
            r = dr + m * (r - dr);

            if (dcOn)
            {
                l = dcHp.process (l, 0);
                r = dcHp.process (r, 1);
            }
            if (monoHz > 0.0f)
            {
                const float sideLow = monoSideLp.process (0.5f * (l - r), 0);
                l -= sideLow;
                r += sideLow;
            }
            l *= gOut;
            r *= gOut;
            if (! std::isfinite (l)) l = 0.0f;
            if (! std::isfinite (r)) r = 0.0f;

            if (limOn)
            {
                const float a = juce::jmax (std::abs (l), std::abs (r));
                limiterEnv = juce::jmax (a, limiterEnv * relCoef);
                const float g = limiterEnv > ceiling ? ceiling / limiterEnv : 1.0f;
                minGain = juce::jmin (minGain, g);
                l = juce::jlimit (-ceiling, ceiling, l * g);
                r = juce::jlimit (-ceiling, ceiling, r * g);
            }

            refs[0][n] = l;
            refs[1][n] = r;
            sumSq += 0.5f * (l * l + r * r);
            peak = juce::jmax (peak, std::abs (l), std::abs (r));
        }

        pos += len;
    }

    meterRms = std::sqrt (sumSq / (float) numSamples);
    meterPeak = peak;
    meterGr = juce::Decibels::gainToDecibels (minGain, -60.0f);
    lastOsStages = osStages;
}

FrankeinBoardAudioProcessor::Meters FrankeinBoardAudioProcessor::readMeters() const
{
    Meters m;
    m.rms = meterRms.load();
    m.peak = meterPeak.load();
    m.grDb = meterGr.load();
    m.latencyMs = (float) (1000.0 * latencyTarget.load() / currentRate);
    return m;
}

void FrankeinBoardAudioProcessor::handleAsyncUpdate()
{
    setLatencySamples (latencyTarget.load());
}

void FrankeinBoardAudioProcessor::timerCallback()
{
    refreshCabinets();
}

void FrankeinBoardAudioProcessor::refreshCabinets()
{
    const juce::ScopedLock sl (prepareLock);
    RigSnapshot snap;
    {
        const juce::ScopedLock rl (rigLock);
        snap = rigBuffer.lastWritten();
    }

    for (int i = 0; i < snap.numSlots; ++i)
    {
        const auto& d = snap.slots[(size_t) i];
        if (! d.used || d.isCustom || d.arch != Arch::cabinet)
            continue;
        const int mic = juce::jlimit (0, 2, (int) std::lround (chainParams[(size_t) i].mode->load()));
        const int key = d.flavour * 3 + mic;
        auto& u = units[(size_t) i];
        if (key == u.loadedCabKey)
            continue;
        u.cabinet.loadImpulseResponse (makeCabinetIR (d.flavour, mic), 48000.0,
                                       juce::dsp::Convolution::Stereo::no, juce::dsp::Convolution::Trim::no,
                                       juce::dsp::Convolution::Normalise::no); // IR is loudness-matched in makeCabinetIR
        u.loadedCabKey = key;
    }
}

//==============================================================================
void FrankeinBoardAudioProcessor::parameterChanged (const juce::String&, float)
{
    // Changes made by the web UI itself must not bounce back into it; everything else (host automation,
    // generic editor, state restore) asks the editor to refresh the page.
    if (applyingFromUi && juce::MessageManager::existsAndIsCurrentThread())
        return;
    uiRefreshRequested = true;
}

bool FrankeinBoardAudioProcessor::setParameterFromUi (const juce::String& id, double value)
{
    auto* param = apvts.getParameter (id);
    if (param == nullptr || ! std::isfinite (value))
        return false;

    float real = (float) value;
    if (id == "global.monoBelowHz")
    {
        // UI sends Hz (0/80/120/180/250); the parameter stores the choice index.
        int best = 0;
        for (int i = 1; i < 5; ++i)
            if (std::abs (kMonoHz[i] - value) < std::abs (kMonoHz[best] - value))
                best = i;
        real = (float) best;
    }

    const auto& range = param->getNormalisableRange();
    const float norm = param->convertTo0to1 (juce::jlimit (range.start, range.end, real));
    if (std::abs (param->getValue() - norm) < 1.0e-6f)
        return true;

    const juce::ScopedValueSetter<bool> svs (applyingFromUi, true);
    param->beginChangeGesture();
    param->setValueNotifyingHost (norm);
    param->endChangeGesture();
    return true;
}

juce::var FrankeinBoardAudioProcessor::makeUiParameterMap() const
{
    auto* obj = new juce::DynamicObject();
    for (auto* p : getParameters())
    {
        auto* rp = dynamic_cast<juce::RangedAudioParameter*> (p);
        if (rp == nullptr)
            continue;
        double v = rp->convertFrom0to1 (rp->getValue());
        if (rp->paramID == "global.monoBelowHz")
            v = kMonoHz[juce::jlimit (0, 4, (int) std::lround (v))];
        obj->setProperty (juce::Identifier (rp->paramID), v);
    }
    return juce::var (obj);
}

void FrankeinBoardAudioProcessor::publishRigPayload (const juce::var& payload, const juce::String& newRigJson)
{
    const auto snap = buildSnapshotFromPayload (payload);
    {
        const juce::ScopedLock rl (rigLock);
        rigBuffer.write (snap);
        rigBuffer.remember (snap);
        rigJson = newRigJson;
    }
    refreshCabinets();
}

bool FrankeinBoardAudioProcessor::handleBridgeEvent (const juce::String& eventId, const juce::var& payload)
{
    if (eventId == "frankeinSync")
        applyUiSync (payload.getProperty ("json", juce::var()).toString());
    else if (eventId == "frankeinSetParameter")
        setParameterFromUi (payload.getProperty ("id", juce::var()).toString(), (double) payload.getProperty ("value", 0.0));
    return eventId == "frankeinReady";
}

void FrankeinBoardAudioProcessor::applyUiSync (const juce::String& json)
{
    const auto payload = juce::JSON::parse (json);
    const auto rig = payload.getProperty ("rig", juce::var());
    if (! rig.isObject() || rig.getProperty ("chain", juce::var()).getArray() == nullptr)
        return;

    // Persist only what the native engine needs to rebuild the rig (no duplicated APVTS map).
    auto* stored = new juce::DynamicObject();
    stored->setProperty ("rig", rig);
    stored->setProperty ("archetypes", payload.getProperty ("archetypes", juce::var()));
    stored->setProperty ("workbench", payload.getProperty ("workbench", juce::var()));
    const juce::var storedVar (stored);
    const auto storedJson = juce::JSON::toString (storedVar, true);

    publishRigPayload (storedVar, juce::JSON::toString (rig, true));
    {
        const juce::ScopedLock rl (rigLock);
        payloadJson = storedJson;
    }
    apvts.state.setProperty (kRigPayloadId, storedJson, nullptr);

    // Per-slot controls straight from the rig (bypass / primary / tone / level / mix / mode), then the APVTS map the
    // sync carries (covers setParameter calls dropped before hydration). Both use the UI's ids and units.
    if (auto* chain = rig.getProperty ("chain", juce::var()).getArray())
        for (int i = 0; i < juce::jmin (kMaxSlots, chain->size()); ++i)
        {
            const auto& unit = chain->getReference (i);
            setParameterFromUi (chainId (i, "bypassed"), (bool) unit.getProperty ("bypassed", false) ? 1.0 : 0.0);
            const auto prm = unit.getProperty ("params", juce::var());
            for (auto* field : { "primary", "tone", "level", "mix", "mode" })
                if (prm.hasProperty (field))
                    setParameterFromUi (chainId (i, field), (double) prm.getProperty (field, 0.0));
        }

    if (auto* map = payload.getProperty ("apvts", juce::var()).getDynamicObject())
        for (const auto& prop : map->getProperties())
            if (prop.value.isDouble() || prop.value.isInt() || prop.value.isInt64() || prop.value.isBool())
                setParameterFromUi (prop.name.toString(), (double) prop.value);
}

juce::String FrankeinBoardAudioProcessor::getUiStateJson() const
{
    const juce::ScopedLock rl (rigLock);
    return rigJson;
}

bool FrankeinBoardAudioProcessor::hasAuthoritativeState() const
{
    const juce::ScopedLock rl (rigLock);
    return rigJson.isNotEmpty();
}

void FrankeinBoardAudioProcessor::restoreRigFromState()
{
    const auto stored = apvts.state.getProperty (kRigPayloadId, juce::var()).toString();
    const auto payload = stored.isNotEmpty() ? juce::JSON::parse (stored) : juce::var();
    const auto rig = payload.getProperty ("rig", juce::var());

    if (rig.isObject() && rig.getProperty ("chain", juce::var()).getArray() != nullptr)
    {
        publishRigPayload (payload, juce::JSON::toString (rig, true));
        const juce::ScopedLock rl (rigLock);
        payloadJson = stored;
    }
    else
    {
        publishRigPayload (juce::var(), {}); // empty rig: clean pass-through until the UI syncs
        const juce::ScopedLock rl (rigLock);
        payloadJson = {};
    }
}

juce::AudioProcessorEditor* FrankeinBoardAudioProcessor::createEditor()
{
#if FRANKEIN_HEADLESS
    return nullptr; // test harness build (no WebView)
#else
    return new FrankeinBoardAudioProcessorEditor (*this);
#endif
}

void FrankeinBoardAudioProcessor::getStateInformation (juce::MemoryBlock& destData)
{
    auto state = apvts.copyState();
    state.setProperty (kSchemaId, kStateSchemaVersion, nullptr);
    {
        const juce::ScopedLock rl (rigLock);
        if (payloadJson.isNotEmpty())
            state.setProperty (kRigPayloadId, payloadJson, nullptr);
        else
            state.removeProperty (kRigPayloadId, nullptr);
    }
    if (auto xml = state.createXml())
        copyXmlToBinary (*xml, destData);
}

void FrankeinBoardAudioProcessor::setStateInformation (const void* data, int sizeInBytes)
{
    auto xml = getXmlFromBinary (data, sizeInBytes);
    if (xml == nullptr || ! xml->hasTagName (apvts.state.getType()))
        return; // foreign / corrupt data: keep current state

    auto tree = juce::ValueTree::fromXml (*xml);
    const int version = (int) tree.getProperty (kSchemaId, 0);

    if (version < 2)
    {
        // v1 (unversioned): only global.* / workbench.* parameters, no rig structure. Parameters that are
        // missing from the old tree (chain.*) fall back to their defaults inside replaceState(); the rig stays
        // empty (non-authoritative) so the web UI hydrates the processor with its own rig on first sync.
        tree.removeProperty (kRigPayloadId, nullptr);
    }

    tree.setProperty (kSchemaId, kStateSchemaVersion, nullptr);
    apvts.replaceState (tree);
    restoreRigFromState();
    uiRefreshRequested = true;
}
} // namespace ModularSoundTech

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter()
{
    return new ModularSoundTech::FrankeinBoardAudioProcessor();
}
