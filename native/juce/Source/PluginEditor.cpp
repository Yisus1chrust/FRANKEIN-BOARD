#include "PluginEditor.h"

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
    addAndMakeVisible (*webView);
#endif
}

FrankeinBoardAudioProcessorEditor::~FrankeinBoardAudioProcessorEditor() = default;

void FrankeinBoardAudioProcessorEditor::paint (juce::Graphics& g)
{
    g.fillAll (juce::Colour::fromRGB (16, 20, 27));
    g.setColour (juce::Colour::fromRGB (247, 244, 236));
    g.setFont (juce::FontOptions (22.0f, juce::Font::bold));
    g.drawFittedText ("FRANKEIN-BOARD // MODULAR SOUND TECHNOLOGIES",
                      getLocalBounds().reduced (24),
                      juce::Justification::centred,
                      1);
}

void FrankeinBoardAudioProcessorEditor::resized()
{
#if JUCE_WEB_BROWSER
    if (webView != nullptr)
        webView->setBounds (getLocalBounds());
#endif
}
} // namespace ModularSoundTech
