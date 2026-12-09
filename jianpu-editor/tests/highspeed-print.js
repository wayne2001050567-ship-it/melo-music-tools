import {highspeedFixture} from './highspeed-fixture.js';
import {renderScore} from '../js/render.js';
document.getElementById('proof').append(...renderScore(highspeedFixture(),{print:true}).pages);
