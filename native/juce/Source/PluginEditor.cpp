#include "PluginEditor.h"
#include <array>

namespace ModularSoundTech
{
FrankeinBoardAudioProcessorEditor::FrankeinBoardAudioProcessorEditor (
    FrankeinBoardAudioProcessor& p)
    : AudioProcessorEditor (&p), processorRef (p)
{
    aspectConstrainer.setFixedAspectRatio (16.0 / 9.0);
    aspectConstrainer.setSizeLimits (960, 540, 2560, 1440);
    setConstrainer (&aspectConstrainer);
    setResizable (true, true);
    setSize (1280, 720);

#if JUCE_WEB_BROWSER
    auto options = juce::WebBrowserComponent::Options {}
                       .withKeepPageLoadedWhenBrowserIsHidden();
    webView = std::make_unique<juce::WebBrowserComponent> (options);

    const auto exeDir = juce::File::getSpecialLocation (juce::File::currentExecutableFile).getParentDirectory();
    const auto projectDir = exeDir.getParentDirectory().getParentDirectory();
    const std::array<juce::File, 6> candidates {
        exeDir.getChildFile ("dist/index.html"),
        exeDir.getChildFile ("web-ui/index.html"),
        projectDir.getChildFile ("dist/index.html"),
        projectDir.getChildFile ("../dist/index.html"),
        juce::File::getCurrentWorkingDirectory().getChildFile ("dist/index.html"),
        juce::File::getCurrentWorkingDirectory().getChildFile ("../dist/index.html")
    };

    bool loaded = false;
    for (const auto& file : candidates)
    {
        if (file.existsAsFile())
        {
            webView->goToURL (juce::URL (file).toString (true));
            loaded = true;
            break;
        }
    }

    if (! loaded)
        webView->goToURL ("http://127.0.0.1:3000");

    addAndMakeVisible (*webView);
#endif
}

FrankeinBoardAudioProcessorEditor::~FrankeinBoardAudioProcessorEditor() = default;

void FrankeinBoardAudioProcessorEditor::paint (juce::Graphics& g)
{
    g.fillAll (juce::Colour::fromRGB (16, 20, 27));
#if ! JUCE_WEB_BROWSER
    g.setColour (juce::Colour::fromRGB (247, 244, 236));
    g.setFont (juce::FontOptions (22.0f, juce::Font::bold));
    g.drawFittedText ("FRANKEIN-BOARD // MODULAR SOUND TECHNOLOGIES",
                      getLocalBounds().reduced (24),
                      juce::Justification::centred,
                      1);
#endif
}

void FrankeinBoardAudioProcessorEditor::resized()
{
#if JUCE_WEB_BROWSER
    if (webView != nullptr)
        webView->setBounds (getLocalBounds());
#endif
}
} // namespace ModularSoundTech
