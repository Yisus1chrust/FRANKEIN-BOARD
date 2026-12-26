#include "RigModel.h"

namespace ModularSoundTech
{
Arch archFromString (const juce::String& s)
{
    static const char* names[] = { "none", "pickup", "tube", "amp", "cabinet", "compressor", "gate", "eq", "drive",
                                   "fuzz", "modulation", "tremolo", "delay", "reverb", "filter", "pitch", "vocal", "misc" };
    for (int i = 0; i < (int) std::size (names); ++i)
        if (s == names[i])
            return (Arch) i;
    return Arch::none;
}

Role roleForKnob (const juce::String& rawLabel, Arch a)
{
    const auto l = rawLabel.toUpperCase();
    auto any = [&l] (std::initializer_list<const char*> words)
    {
        for (auto* w : words)
            if (l.contains (w))
                return true;
        return false;
    };

    // Label semantics first (the user names enclosure knobs: "TUBE GAIN", "BASS BOOST", "PLATE VOLT"...)
    if (any ({ "BIAS", "TRIM" }))                                              return Role::bias;
    if (any ({ "PLATE", "VOLT", "SAG", "HEADROOM" }))                          return Role::plate;
    if (any ({ "BASS", "LOW" }))                                               return Role::bass;
    if (any ({ "MID" }))                                                       return Role::mid;
    if (any ({ "TREB", "HIGH", "PRESENCE", "BRIGHT", "TOP" }))                 return Role::treble;
    if (any ({ "MIX", "BLEND", "WET" }))                                       return Role::mix;
    if (any ({ "GAIN", "DRIVE", "FUZZ", "DIST", "SAT", "PREAMP", "BOOST", "CRUNCH", "GRIT" })) return Role::gain;
    if (any ({ "LEVEL", "VOLUME", "OUTPUT", "MASTER", "VOL" }))                return Role::level;
    if (any ({ "TONE", "WARMTH", "COLOR", "COLOUR", "FILTER" }))               return Role::tone;

    switch (a)
    {
        case Arch::drive: case Arch::fuzz: case Arch::tube: case Arch::amp: case Arch::misc: return Role::gain;
        case Arch::delay: case Arch::reverb:                                                 return Role::time;
        case Arch::modulation: case Arch::tremolo:                                           return Role::rate;
        case Arch::compressor: case Arch::gate:                                              return Role::comp;
        default:                                                                              return Role::filter;
    }
}

bool isNonlinear (const SlotDesc& d)
{
    if (! d.used)
        return false;

    if (d.isCustom)
    {
        for (int i = 0; i < d.numKnobs; ++i)
        {
            const auto& k = d.knobs[(size_t) i];
            if (k.role == Role::gain || k.role == Role::plate || k.role == Role::bias
                || k.arch == Arch::drive || k.arch == Arch::fuzz || k.arch == Arch::tube || k.arch == Arch::amp)
                return true;
        }
        return false;
    }

    return d.arch == Arch::drive || d.arch == Arch::fuzz || d.arch == Arch::tube
        || d.arch == Arch::amp || d.arch == Arch::misc;
}

static int flavourFor (Arch a, const juce::String& id)
{
    auto has = [&id] (std::initializer_list<const char*> words)
    {
        for (auto* w : words)
            if (id.containsIgnoreCase (w))
                return true;
        return false;
    };

    switch (a)
    {
        case Arch::pickup:  return has ({ "p90", "soapbar" }) ? 1 : has ({ "hb", "humbuck", "paf", "active", "emg" }) ? 2
                                 : has ({ "bass", "jazz", "precision" }) ? 3 : 0;
        case Arch::drive:   return has ({ "808", "ts", "screamer", "od", "klon", "blues" }) ? 0
                                 : has ({ "rat", "dist", "ds", "metal", "plus" }) ? 1 : 2;
        case Arch::amp:     return has ({ "twin", "fender", "deluxe", "clean", "jc" }) ? 0 : has ({ "vox", "ac30", "ac15" }) ? 1
                                 : has ({ "mesa", "rect", "5150", "metal", "modern" }) ? 3
                                 : has ({ "svt", "ampeg", "bass" }) ? 4 : 2;
        case Arch::cabinet: return has ({ "1x12", "open" }) ? 2 : has ({ "2x12" }) ? 1
                                 : has ({ "4x10", "8x10", "bass", "15" }) ? 3 : 0;
        case Arch::misc:    return has ({ "transformer" }) ? 1 : has ({ "sag" }) ? 2 : has ({ "capacitor" }) ? 3
                                 : has ({ "hum", "ground" }) ? 4 : has ({ "stereo", "matrix" }) ? 5 : 0;
        default:            return (int) ((std::uint32_t) id.hashCode() % 3u);
    }
}

RigSnapshot buildSnapshotFromPayload (const juce::var& payload)
{
    RigSnapshot snap;
    const auto rig = payload.getProperty ("rig", juce::var());
    const auto archetypes = payload.getProperty ("archetypes", juce::var());
    const auto* chain = rig.getProperty ("chain", juce::var()).getArray();
    const auto embedded = rig.getProperty ("embeddedCustomPedals", juce::var());

    if (chain == nullptr)
        return snap;

    auto archOf = [&archetypes] (const juce::String& modelId, const juce::var& fallback)
    {
        auto a = archFromString (archetypes.getProperty (juce::Identifier (modelId.isEmpty() ? "_" : modelId), juce::var()).toString());
        if (a == Arch::none)
            a = archFromString (fallback.toString());
        return a;
    };

    snap.numSlots = juce::jmin (kMaxSlots, chain->size());

    for (int i = 0; i < snap.numSlots; ++i)
    {
        const auto& unit = chain->getReference (i);
        auto& d = snap.slots[(size_t) i];
        const auto modelId = unit.getProperty ("modelId", "").toString();
        d.used = true;
        d.modelHash = (std::uint32_t) modelId.hashCode();

        if (modelId.startsWith ("custom:"))
        {
            d.isCustom = true;
            d.arch = Arch::misc;
            const auto cid = modelId.fromFirstOccurrenceOf ("custom:", false, false);
            const auto defVar = cid.isNotEmpty() ? embedded.getProperty (juce::Identifier (cid), juce::var()) : juce::var();
            if (! defVar.isObject())
            {
                d.customEngaged = false; // definition missing: pass-through, never silence
                continue;
            }

            d.customEngaged = (bool) defVar.getProperty ("engaged", true);
            const auto overridesK = unit.getProperty ("customParamValues", juce::var());
            const auto overridesS = unit.getProperty ("customSwitchValues", juce::var());

            juce::String sig;
            if (auto* knobs = defVar.getProperty ("assignedKnobs", juce::var()).getArray())
                for (auto& k : *knobs)
                {
                    if (! k.isObject() || d.numKnobs >= kMaxKnobs)
                        continue;
                    auto& ck = d.knobs[(size_t) d.numKnobs++];
                    const auto kid = k.getProperty ("id", "").toString();
                    ck.arch = archOf (k.getProperty ("sourceModelId", "").toString(),
                                      k.getProperty ("dspBinding", juce::var()).getProperty ("archetype", ""));
                    ck.role = roleForKnob (k.getProperty ("label", "").toString(), ck.arch);
                    const auto ov = kid.isNotEmpty() ? overridesK.getProperty (juce::Identifier (kid), juce::var()) : juce::var();
                    ck.value = juce::jlimit (0.0f, 1.0f, (float) (double) (ov.isVoid() ? k.getProperty ("value", 0.5) : ov));
                    ck.depth = juce::jlimit (0.0f, 1.0f, (float) (double) k.getProperty ("depth", 0.65));
                    const auto wf = k.getProperty ("waveform", "sine").toString();
                    ck.waveform = wf == "triangle" ? 1 : wf == "square" ? 2 : 0;
                    ck.sync = k.getProperty ("lfoSync", "free").toString() == "sync";
                    sig << kid << (int) ck.role << ";";
                }

            if (auto* sws = defVar.getProperty ("assignedSwitches", juce::var()).getArray())
                for (auto& s : *sws)
                {
                    if (! s.isObject() || d.numSwitches >= kMaxSwitches)
                        continue;
                    auto& cs = d.switches[(size_t) d.numSwitches++];
                    const auto sid = s.getProperty ("id", "").toString();
                    const auto label = s.getProperty ("label", "").toString().toUpperCase();
                    cs.arch = archOf (s.getProperty ("sourceModelId", "").toString(), juce::var());
                    cs.isClip = label.contains ("CLIP") || label.contains ("BIAS") || label.contains ("VALVE")
                             || label.contains ("TUBE") || label.contains ("DIODE") || label.contains ("TYPE");
                    const auto ov = sid.isNotEmpty() ? overridesS.getProperty (juce::Identifier (sid), juce::var()) : juce::var();
                    cs.index = juce::jlimit (0, 2, (int) (ov.isVoid() ? s.getProperty ("activeIndex", 0) : ov));
                    sig << sid << ";";
                }

            // Structural identity (not values): processors reset only when the enclosure layout changes.
            d.modelHash ^= (std::uint32_t) sig.hashCode();
            continue;
        }

        d.arch = archOf (modelId, juce::var());
        if (modelId == "misc_vacuum_tube_stage")
            d.arch = Arch::tube;
        if (d.arch == Arch::none)
            d.arch = Arch::eq; // unknown model: gentle, never silent
        d.flavour = flavourFor (d.arch, modelId);
    }

    return snap;
}
} // namespace ModularSoundTech
