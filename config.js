/* AMGReach settings for the public site (these values are public by design; keep secrets out of this file).

   googleClientId  Gmail sign-up. Google Cloud Console > APIs & Services > Credentials > OAuth client ID (Web application),
                   "Authorized JavaScript origins": https://mykai.food (and https://mglikas1234.github.io)

   mapsApiKey      Live Google map in order tracking (shop, address, courier moving on the map).
                   Google Cloud Console > APIs & Services > Library: enable "Maps JavaScript API" and "Directions API",
                   then Credentials > Create credentials > API key. Restrict it: Application restrictions = Websites,
                   https://mykai.food/* and https://mglikas1234.github.io/*  ; API restrictions = the two APIs above. Needs a billing account
                   (Google gives a monthly free allowance).

   firebase        Real SMS codes (customer and courier verification, courier log-in).
                   console.firebase.google.com > Add project > Build > Authentication > Sign-in method > Phone: Enable.
                   Authentication > Settings > Authorized domains: add mykai.food (and mglikas1234.github.io)
                   Project settings > General > Your apps > Web app (</>) > copy the firebaseConfig object here.

   Leave a value empty to keep the demo behaviour for that feature. */
window.AMG_CONFIG = {
  googleClientId: '478040512098-834lksc0q04gv847rdnp96dvcod816jt.apps.googleusercontent.com',
  mapsApiKey: 'AIzaSyBwL8yb6vWVgw-oxwZt9RdBvG3rCQjtsNk',
  firebase: {
    apiKey: "AIzaSyCZQBKzZm9JEaHA5w0Fe7DhvbgDBv-e0IY",
    authDomain: "amgreach.firebaseapp.com",
    projectId: "amgreach",
    storageBucket: "amgreach.firebasestorage.app",
    messagingSenderId: "503682492578",
    appId: "1:503682492578:web:419dc39c8d9b5230258ffb",
    measurementId: "G-XKCLV9M97D"
  }
};
