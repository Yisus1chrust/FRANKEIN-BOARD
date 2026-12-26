#pragma once

#include <juce_core/juce_core.h>
#include <array>
#include <atomic>
#include <cstdint>

namespace ModularSoundTech
{
constexpr int kMaxSlots    = 16; // chain.<0..15>.* APVTS slots
constexpr int kMaxKnobs    = 6;  // custom enclosure knob slots
constexpr int kMaxSwitches = 3;  // custom enclosure switch slots

/** Mirrors DspArchetype in src/dsp/catalog.ts. */
enum class Arch : int
{
    none = 0, pickup, tube, amp, cabinet, compressor, gate, eq, drive, fuzz,
    modulation, tremolo, delay, reverb, filter, pitch, vocal, misc
};

/** What an assigned custom-pedal knob/switch controls inside the custom enclosure engine. */
enum class Role : int
{
    none = 0, gain, bass, mid, treble, tone, level, plate, mix, time, rate, comp, filter, bias
};

struct CustomKnob
{
    Role role = Role::none;
    Arch arch = Arch::none;
    float value = 0.5f;  // 0..1 normalised (customParamValues override or knob.value)
    float depth = 0.65f; // 0..1
    int waveform = 0;    // 0 sine, 1 triangle, 2 square
    bool sync = false;
};

struct CustomSwitch
{
    Arch arch = Arch::none;
    int index = 0;      // 0..2
    bool isClip = false; // selects the clipping / valve curve
};

struct SlotDesc
{
    bool used = false;
    Arch arch = Arch::none;
    int flavour = 0;          // model-specific voicing inside an archetype
    std::uint32_t modelHash = 0;
    bool isCustom = false;
    bool customEngaged = true;
    int numKnobs = 0, numSwitches = 0;
    std::array<CustomKnob, kMaxKnobs> knobs {};
    std::array<CustomSwitch, kMaxSwitches> switches {};
};

/** Immutable, allocation-free description of the rig structure handed to the audio thread. */
struct RigSnapshot
{
    int numSlots = 0;
    std::array<SlotDesc, kMaxSlots> slots {};
};

Arch archFromString (const juce::String&);
Role roleForKnob (const juce::String& label, Arch sourceArch);
bool isNonlinear (const SlotDesc&);

/** Builds a snapshot from the UI's syncState payload ({ rig, archetypes, ... }). Message thread only. */
RigSnapshot buildSnapshotFromPayload (const juce::var& payload);

/** Single-producer / single-consumer triple buffer: writer never blocks the reader, no allocation. */
class SnapshotTripleBuffer
{
public:
    void write (const RigSnapshot& s) noexcept
    {
        buffers[(size_t) writeIndex] = s;
        writeIndex = middle.exchange (writeIndex | freshBit) & indexMask;
    }

    /** Audio thread: returns the newest published snapshot. */
    const RigSnapshot& read (bool& changed) noexcept
    {
        changed = false;
        if ((middle.load (std::memory_order_acquire) & freshBit) != 0)
        {
            readIndex = middle.exchange (readIndex) & indexMask;
            changed = true;
        }
        return buffers[(size_t) readIndex];
    }

    /** Message thread: last snapshot handed to write(). */
    const RigSnapshot& lastWritten() const noexcept { return lastCopy; }
    void remember (const RigSnapshot& s) { lastCopy = s; }

private:
    static constexpr int freshBit = 4, indexMask = 3;
    std::array<RigSnapshot, 3> buffers {};
    std::atomic<int> middle { 1 };
    int writeIndex = 2, readIndex = 0;
    RigSnapshot lastCopy {};
};
} // namespace ModularSoundTech
