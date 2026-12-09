import {chordFixture} from './chord-fixture.js';
import {renderScore} from '../js/render.js';
document.getElementById('proof').append(...renderScore(chordFixture(),{print:true}).pages);
