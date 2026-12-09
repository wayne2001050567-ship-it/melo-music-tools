import {modesFixture} from './modes-fixture.js';
import {renderScore} from '../js/render.js';
document.getElementById('proof').append(...renderScore(modesFixture(),{print:true}).pages);
