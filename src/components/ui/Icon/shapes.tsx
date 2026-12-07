/**
 * The shapes of the icons on a 24x24 grid. Lines take the color of the text.
 * `accent` draws with the color of the theme, `filled` also fills with it and
 * `solid` fills with the color of the text. Other classes are for motion, see
 * `_icons.scss`.
 */
export const SHAPES = {
  dashboard: (
    <>
      <g className="wheel">
        <circle cx="12" cy="12" r="9.2" />
        <circle cx="12" cy="12" r="2.9" />
        <path d="M9.1 12H2.8M14.9 12h6.3M12 14.9v6.3" />
        <path className="accent mark" d="M9.7 3.1a9.2 9.2 0 0 1 4.6 0" />
      </g>
    </>
  ),
  base: (
    <>
      <rect x="2.8" y="2.8" width="18.4" height="18.4" rx="4.6" />
      <circle cx="12" cy="12" r="5.4" />
      <g className="solid">
        <circle cx="6.1" cy="6.1" r=".95" />
        <circle cx="17.9" cy="6.1" r=".95" />
        <circle cx="6.1" cy="17.9" r=".95" />
        <circle cx="17.9" cy="17.9" r=".95" />
      </g>
      <path
        className="accent rotor"
        d="M12 12V9.1M12 12l2.5 1.45M12 12l-2.5 1.45"
      />
    </>
  ),
  pedals: (
    <>
      <path d="M2.5 21h19" />
      <g className="pedal clutch">
        <path className="arm" d="M5 14.4V21" />
        <rect className="pad" x="2.7" y="7" width="4.6" height="7.4" rx="1.4" />
      </g>
      <g className="pedal brake">
        <path className="arm" d="M12 12.6V21" />
        <rect
          className="pad"
          x="9.1"
          y="6.2"
          width="5.8"
          height="6.4"
          rx="1.4"
        />
      </g>
      <g className="pedal throttle">
        <path className="arm" d="M19 15v6" />
        <rect
          className="pad accent filled"
          x="16.7"
          y="4.2"
          width="4.6"
          height="10.8"
          rx="1.4"
        />
      </g>
    </>
  ),
  compatibility: (
    <>
      <rect x="2.5" y="3.8" width="19" height="13" rx="2.8" />
      <path d="M12 16.8v3.7M8.2 20.5h7.6" />
      <path
        className="accent draw"
        pathLength={1}
        d="M8.2 10.4l2.6 2.6 5-5.3"
      />
    </>
  ),
  effects: (
    <>
      <g className="shake">
        <circle cx="12" cy="12" r="4.9" />
        <path d="M7.2 12h9.6M12 12v4.8" />
      </g>
      <path className="accent push" d="M4.7 7.4a8.7 8.7 0 0 0 0 9.2" />
      <path className="accent push" d="M19.3 7.4a8.7 8.7 0 0 1 0 9.2" />
      <path className="accent push far" d="M1.9 5.3a12.4 12.4 0 0 0 0 13.4" />
      <path className="accent push far" d="M22.1 5.3a12.4 12.4 0 0 1 0 13.4" />
    </>
  ),
  monitoring: (
    <>
      <path d="M3.2 3.2V18a2.8 2.8 0 0 0 2.8 2.8h14.8" />
      <path
        className="accent draw"
        pathLength={1}
        d="M7 15.2l3.1-5.4 3.1 3.6 3.1-7 3.9 4.7"
      />
    </>
  ),
  protocol: (
    <>
      <rect x="5.3" y="5.3" width="13.4" height="13.4" rx="3" />
      <path d="M9.3 2.3v3M14.7 2.3v3M9.3 18.7v3M14.7 18.7v3M2.3 9.3h3M2.3 14.7h3M18.7 9.3h3M18.7 14.7h3" />
      <path
        className="accent draw"
        pathLength={1}
        d="M8.2 13.9h1.7v-3.8h2.3v3.8h2.3v-3.8h1.3"
      />
    </>
  ),
  pins: (
    <>
      <rect x="2.5" y="11.2" width="19" height="10" rx="2.8" />
      <g className="solid dots">
        <circle cx="7" cy="14.6" r="1.15" />
        <circle cx="17" cy="14.6" r="1.15" />
        <circle cx="7" cy="18" r="1.15" />
        <circle cx="12" cy="18" r="1.15" />
        <circle cx="17" cy="18" r="1.15" />
      </g>
      <path
        className="accent wire"
        d="M12 14.6V8.9c0-1.9 1-2.9 2.9-2.9h1.2c1.9 0 2.9-1 2.9-2.9v-.6"
      />
    </>
  ),
  buttons: (
    <>
      <circle className="push_button" cx="12" cy="5.4" r="2.9" />
      <circle className="push_button" cx="18.6" cy="12" r="2.9" />
      <circle className="push_button" cx="12" cy="18.6" r="2.9" />
      <circle className="push_button accent filled" cx="5.4" cy="12" r="2.9" />
    </>
  ),
  axes: (
    <>
      <path d="M12 2.6v18.8M2.6 12h18.8M9.8 4.8 12 2.6l2.2 2.2M9.8 19.2l2.2 2.2 2.2-2.2M4.8 9.8 2.6 12l2.2 2.2M19.2 9.8l2.2 2.2-2.2 2.2" />
      <circle className="accent filled stick" cx="16.6" cy="7.4" r="2.1" />
    </>
  ),
  autoProfiles: (
    <>
      <path d="M7.6 5.9A2.9 2.9 0 0 1 10.4 3h7.7A2.9 2.9 0 0 1 21 5.9v7.7a2.9 2.9 0 0 1-2.9 2.8" />
      <g className="front">
        <rect x="3" y="7.6" width="13.4" height="13.4" rx="2.9" />
        <path className="accent filled" d="M8 11.6v5.4l4.4-2.7z" />
      </g>
    </>
  ),
  settings: (
    <>
      <path
        className="gear"
        d="M10.16 5.35L10.43 2.83L13.57 2.83L13.84 5.35L15.40 6.00L17.37 4.41L19.59 6.63L18.00 8.60L18.65 10.16L21.17 10.43L21.17 13.57L18.65 13.84L18.00 15.40L19.59 17.37L17.37 19.59L15.40 18.00L13.84 18.65L13.57 21.17L10.43 21.17L10.16 18.65L8.60 18.00L6.63 19.59L4.41 17.37L6.00 15.40L5.35 13.84L2.83 13.57L2.83 10.43L5.35 10.16L6.00 8.60L4.41 6.63L6.63 4.41L8.60 6.00Z"
      />
      <circle className="accent" cx="12" cy="12" r="2.7" />
    </>
  ),
  gearbox: (
    <>
      <path d="M4.8 5v14M12 5v14M19.2 5v14M4.8 12h14.4" />
      <circle className="accent filled knob" cx="4.8" cy="5" r="2.9" />
    </>
  ),
  handbrake: (
    <>
      <path d="M2.5 21h19M4.4 21v-2.6a2.7 2.7 0 0 1 2.7-2.7h3.6a2.7 2.7 0 0 1 2.7 2.7V21" />
      <g className="lever">
        <path d="M8.9 15.7l3.8-4" />
        <path d="M12 9.5l4.7-4.9a2.2 2.2 0 0 1 3.1 3l-4.7 5a2.2 2.2 0 0 1-3.1-3.1z" />
        <path className="accent" d="M19.6 4.6l1.4-1.5" />
      </g>
    </>
  ),
  power: (
    <>
      <path d="M16.6 5.2H6.4a3.9 3.9 0 0 0-3.9 3.9v5.8a3.9 3.9 0 0 0 3.9 3.9h10.2z" />
      <path d="M16.6 9h4.7M16.6 15h4.7" />
      <path
        className="accent filled bolt"
        d="M10.6 7.9 6.9 12.7h2.6l-.7 3.4 3.8-4.9H10z"
      />
    </>
  ),
  rotation: (
    <>
      <path d="M5.4 18.2a9.1 9.1 0 1 1 13.2 0M5.2 14.8l.2 3.4-3.4-.4M18.8 14.8l-.2 3.4 3.4-.4" />
      <g className="needle">
        <path className="accent" d="M12 12V6.4" />
      </g>
      <circle className="solid" cx="12" cy="12" r="1.6" />
    </>
  ),
  appearance: (
    <>
      <rect x="2.8" y="4" width="18.4" height="16" rx="3" />
      <path d="M12 4v16M12 8.5a3.5 3.5 0 0 0 0 7" />
      <path className="accent filled" d="M12 8.5a3.5 3.5 0 0 1 0 7z" />
    </>
  ),
  menu: (
    <>
      <rect x="2.8" y="3.5" width="18.4" height="17" rx="3" />
      <path className="draw" pathLength={1} d="M13 9h4.5" />
      <path className="draw" pathLength={1} d="M13 13h4.5" />
      <path d="M9.5 3.5v17" />
      <path className="accent mark" d="M6.1 8v.01M6.1 12v.01M6.1 16v.01" />
    </>
  ),
  license: (
    <g className="key">
      <circle cx="8" cy="15.5" r="5.2" />
      <path d="M11.8 11.7 20.6 3M17 6.6l3 3M14 9.6l1.9 1.9" />
      <circle className="accent filled" cx="8" cy="15.5" r="1.2" />
    </g>
  ),
  feedback: (
    <>
      <path d="M4 5.8A2.8 2.8 0 0 1 6.8 3h10.4A2.8 2.8 0 0 1 20 5.8v7.4a2.8 2.8 0 0 1-2.8 2.8H11l-5 4.5V16a2 2 0 0 1-2-2z" />
      <path className="accent draw" pathLength={1} d="M8.5 8h7" />
      <path className="accent draw" pathLength={1} d="M8.5 11.5h4" />
    </>
  ),
  about: (
    <>
      <circle cx="12" cy="12" r="9.2" />
      <path d="M12 11.2v5.3" />
      <path className="accent mark" d="M12 7.6v.01" />
    </>
  ),
};
