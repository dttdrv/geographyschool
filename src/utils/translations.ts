import type { MapStyleId } from '../components/Map/mapStyles';

export type SupportedLanguage = 'en' | 'bg' | 'it';

export interface Translation {
    tools: {
        draw: string;
        marker: string;
        measure: string;
        layers: string;
        continents: string;
    };
    layers: Record<MapStyleId, string>;
    overlays: {
        graticules: string;
        labels: string;
        borders: string;
        administrativeRegions: string;
        selectCountry: string;
        none: string;
        rain: string;
        terrain3d: string;
    };
    ui: {
        measurement: string;
        mapLayers: string;
        overlays: string;
        continents: string;
        language: string;
        about: string;
        developedBy: string;
        searchPlaceholder: string;
        clearMeasurement: string;
    };
    search: {
        noResults: string;
        loading: string;
        continent: string;
        ocean: string;
        country: string;
        capital: string;
        city: string;
        town: string;
        village: string;
        landmark: string;
        street: string;
        district: string;
    };
    legend: {
        precipitation: string;
        temp: string;
        elevation: string;
        light: string;
        moderate: string;
        heavy: string;
    };
    marker: {
        selectedLocation: string;
        openInGoogleMaps: string;
        removeMarker: string;
        lat: string;
        lng: string;
        copy: string;
    };
    view: {
        hideUI: string;
        showUI: string;
        fullscreen: string;
        exitFullscreen: string;
        globe: string;
        flat: string;
    };
    controls: {
        zoomIn: string;
        zoomOut: string;
        locateMe: string;
        locateUnsupported: string;
        locateFailed: string;
    };
}

export const translations: Record<SupportedLanguage, Translation> = {

    en: {
        tools: {
            draw: 'Draw',
            marker: 'Marker',
            measure: 'Measure',
            layers: 'Layers',
            continents: 'Continents'
        },
        layers: {
            political: 'Political',
            satellite: 'Satellite',
            topographic: 'Topographic'
        },
        overlays: {
            graticules: 'Grid',
            labels: 'Hide Labels',
            borders: 'Country Borders',
            administrativeRegions: 'Administrative Regions',
            selectCountry: 'Select Country',
            none: 'None',
            rain: 'Rain',
            terrain3d: '3D terrain'
        },
        ui: {
            measurement: 'Measurement',
            mapLayers: 'MAP STYLE',
            overlays: 'OVERLAYS',
            continents: 'Continents',
            language: 'Language',
            about: 'About',
            developedBy: 'Developed by',
            searchPlaceholder: 'Search location...',
            clearMeasurement: 'Clear measurement'
        },
        search: {
            noResults: 'No locations found for',
            loading: 'Loading search...',
            continent: 'Continent',
            ocean: 'Ocean',
            country: 'Country',
            capital: 'Capital',
            city: 'City',
            town: 'Town',
            village: 'Village',
            landmark: 'Landmark',
            street: 'Street',
            district: 'District'
        },
        legend: {
            precipitation: 'Precipitation',
            temp: 'Land Surface Temp (°C)',
            elevation: 'Elevation (m)',
            light: 'Light',
            moderate: 'Moderate',
            heavy: 'Heavy'
        },
        marker: {
            selectedLocation: 'Selected Location',
            openInGoogleMaps: 'Open in Google Maps',
            removeMarker: 'Remove Marker',
            lat: 'Lat',
            lng: 'Lng',
            copy: 'Copy coordinates'
        },
        view: {
            hideUI: 'Hide UI',
            showUI: 'Show UI',
            fullscreen: 'Full Screen',
            exitFullscreen: 'Exit Full Screen',
            globe: 'Globe view',
            flat: 'Flat map'
        },
        controls: {
            zoomIn: 'Zoom In',
            zoomOut: 'Zoom Out',
            locateMe: 'Locate Me',
            locateUnsupported: 'This browser cannot share your location.',
            locateFailed: 'Could not get your location.'
        }
    },
    bg: {
        tools: {
            draw: 'Рисуване',
            marker: 'Маркер',
            measure: 'Измерване',
            layers: 'Слоеве',
            continents: 'Континенти'
        },
        layers: {
            political: 'Политическа',
            satellite: 'Сателитна',
            topographic: 'Топографска'
        },
        overlays: {
            graticules: 'Мрежа',
            labels: 'Скрий етикетите',
            borders: 'Държавни граници',
            administrativeRegions: 'Административни Области',
            selectCountry: 'Избери Държава',
            none: 'Няма',
            rain: 'Дъжд',
            terrain3d: '3D релеф'
        },
        ui: {
            measurement: 'Измерване',
            mapLayers: 'СТИЛ НА КАРТАТА',
            overlays: 'СЛОЕВЕ',
            continents: 'Континенти',
            language: 'Език',
            about: 'За приложението',
            developedBy: 'Разработено от',
            searchPlaceholder: 'Търсене на локация...',
            clearMeasurement: 'Изчисти измерването'
        },
        search: {
            noResults: 'Не са намерени локации за',
            loading: 'Зареждане на търсене...',
            continent: 'Континент',
            ocean: 'Океан',
            country: 'Държава',
            capital: 'Столица',
            city: 'Град',
            town: 'Градче',
            village: 'Село',
            landmark: 'Забележителност',
            street: 'Улица',
            district: 'Квартал'
        },
        legend: {
            precipitation: 'Валежи',
            temp: 'Температура на повърхността (°C)',
            elevation: 'Надморска височина (м)',
            light: 'Леки',
            moderate: 'Умерени',
            heavy: 'Тежки'
        },
        marker: {
            selectedLocation: 'Избрана локация',
            openInGoogleMaps: 'Отвори в Google Maps',
            removeMarker: 'Премахни маркера',
            lat: 'Шир',
            lng: 'Дълж',
            copy: 'Копирай координатите'
        },
        view: {
            hideUI: 'Скрий UI',
            showUI: 'Покажи UI',
            fullscreen: 'Пълен Екран',
            exitFullscreen: 'Изход от Пълен Екран',
            globe: 'Глобус',
            flat: 'Плоска карта'
        },
        controls: {
            zoomIn: 'Увеличи',
            zoomOut: 'Намали',
            locateMe: 'Моята Локация',
            locateUnsupported: 'Този браузър не може да сподели местоположението ви.',
            locateFailed: 'Местоположението ви не може да бъде определено.'
        }
    },
    it: {
        tools: {
            draw: 'Disegna',
            marker: 'Marcatore',
            measure: 'Misura',
            layers: 'Livelli',
            continents: 'Continenti'
        },
        layers: {
            political: 'Politica',
            satellite: 'Satellite',
            topographic: 'Topografica'
        },
        overlays: {
            graticules: 'Reticolo',
            labels: 'Nascondi Etichette',
            borders: 'Confini Nazionali',
            administrativeRegions: 'Regioni Amministrative',
            selectCountry: 'Seleziona Paese',
            none: 'Nessuno',
            rain: 'Pioggia',
            terrain3d: 'Rilievo 3D'
        },
        ui: {
            measurement: 'Misurazione',
            mapLayers: 'STILE MAPPA',
            overlays: 'SOVRAPPOSIZIONI',
            continents: 'Continenti',
            language: 'Lingua',
            about: 'Informazioni',
            developedBy: 'Sviluppato da',
            searchPlaceholder: 'Cerca posizione...',
            clearMeasurement: 'Cancella misura'
        },
        search: {
            noResults: 'Nessuna posizione trovata per',
            loading: 'Caricamento ricerca...',
            continent: 'Continente',
            ocean: 'Oceano',
            country: 'Paese',
            capital: 'Capitale',
            city: 'Città',
            town: 'Cittadina',
            village: 'Villaggio',
            landmark: 'Punto di interesse',
            street: 'Via',
            district: 'Quartiere'
        },
        legend: {
            precipitation: 'Precipitazioni',
            temp: 'Temp. Superficie (°C)',
            elevation: 'Altitudine (m)',
            light: 'Leggera',
            moderate: 'Moderata',
            heavy: 'Forte'
        },
        marker: {
            selectedLocation: 'Posizione Selezionata',
            openInGoogleMaps: 'Apri in Google Maps',
            removeMarker: 'Rimuovi Marcatore',
            lat: 'Lat',
            lng: 'Lng',
            copy: 'Copia coordinate'
        },
        view: {
            hideUI: 'Nascondi UI',
            showUI: 'Mostra UI',
            fullscreen: 'Schermo Intero',
            exitFullscreen: 'Esci da Schermo Intero',
            globe: 'Globo',
            flat: 'Mappa piana'
        },
        controls: {
            zoomIn: 'Ingrandisci',
            zoomOut: 'Riduci',
            locateMe: 'La Mia Posizione',
            locateUnsupported: 'Questo browser non può condividere la tua posizione.',
            locateFailed: 'Impossibile ottenere la tua posizione.'
        }
    }
};
