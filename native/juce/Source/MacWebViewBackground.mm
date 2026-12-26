// macOS only: make the WKWebView non-opaque until the page paints, so the editor's own
// background (the web UI body #0e1116) shows instead of a black/white WKWebView layer.
#include <juce_gui_extra/juce_gui_extra.h>
#import <WebKit/WebKit.h>

namespace ModularSoundTech
{
static void prepareView (NSView* view, juce::Colour bg)
{
    if (view == nil)
        return;

    if ([view isKindOfClass: [WKWebView class]])
    {
        auto* wk = (WKWebView*) view;
        @try { [wk setValue: @NO forKey: @"drawsBackground"]; } @catch (NSException*) {}

        if (@available (macOS 12.0, *))
            wk.underPageBackgroundColor = [NSColor colorWithSRGBRed: bg.getFloatRed()
                                                              green: bg.getFloatGreen()
                                                               blue: bg.getFloatBlue()
                                                              alpha: 1.0];
    }

    for (NSView* child in [view subviews])
        prepareView (child, bg);
}

void frankeinPrepareMacWebView (juce::Component& browser, juce::Colour bg)
{
    for (auto* child : browser.getChildren())
        if (auto* nsv = dynamic_cast<juce::NSViewComponent*> (child))
            prepareView ((NSView*) nsv->getView(), bg);
}
} // namespace ModularSoundTech
