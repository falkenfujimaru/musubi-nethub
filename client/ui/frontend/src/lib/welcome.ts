const ART = `
    __  __                 _     _
   |  \\/  |_   _ ___ _   _ | |__ (_)
   | |\\/| | | | / __| | | || '_ \\| |
   | |  | | |_| \\__ \\ |_| || |_) | |
   |_|  |_|\\__,_|___/\\__,_||_.__/|_|
`;

export function welcome() {
    const message = `%c${ART}%c
Musubi — Sovereign WireGuard Mesh Network
Self-hosted on Futago: https://musubi.futago.dev

Source:  https://github.com/falkenfujimaru/musubi-nethub
Console: https://musubi.futago.dev
`;

    // Intentional Musubi ASCII banner in the devtools console.
    // eslint-disable-next-line no-console
    console.log(
        message,
        "color: #e60036; font-family: monospace; font-weight: normal; line-height: 1;",
        "color: #5b6377; font-family: monospace; font-weight: normal; line-height: 1.4;",
    );
}
